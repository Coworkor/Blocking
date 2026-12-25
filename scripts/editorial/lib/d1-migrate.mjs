/**
 * Pure SQLite/D1 schema parser and idempotent additive column migration helper.
 * Prevents manual `ALTER TABLE` failures when `src/server/db/schema.sql` adds
 * new columns to existing local Miniflare or remote production D1 tables.
 */

import { D1_ID } from './config.mjs';
import { extractJsonFromOutput, runCfWithRetry } from './cf-exec.mjs';

const TABLE_CONSTRAINT_RE = /^(?:PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK|CONSTRAINT)\b/i;

function splitSqlColumnDefs(body) {
  const parts = [];
  let depth = 0;
  let inSingle = false;
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && body[i - 1] !== '\\') {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (!inSingle) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) {
        parts.push(current);
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

export function parseSchemaTableColumns(schemaSql) {
  const tables = [];
  const tableRe = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*?)\)\s*;/gi;
  let m;
  while ((m = tableRe.exec(String(schemaSql || ''))) !== null) {
    const table = m[1];
    const body = m[2].replace(/--[^\r\n]*/g, '');
    const columns = [];
    for (const rawPart of splitSqlColumnDefs(body)) {
      const line = rawPart.trim();
      if (!line || TABLE_CONSTRAINT_RE.test(line)) continue;
      const colMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s+([\s\S]+)$/);
      if (!colMatch) continue;
      const name = colMatch[1];
      const definition = colMatch[2].replace(/\s+/g, ' ').trim();
      const isNotNull = /\bNOT\s+NULL\b/i.test(definition);
      const hasDefault = /\bDEFAULT\b/i.test(definition);
      const isPrimaryKey = /\bPRIMARY\s+KEY\b/i.test(definition);
      const isUnique = /\bUNIQUE\b/i.test(definition);
      columns.push({ name, definition, isNotNull, hasDefault, isPrimaryKey, isUnique });
    }
    tables.push({ table, columns });
  }
  return tables;
}

export function computeMissingColumnMigrations(schemaTables, existingColumnsByTable) {
  const migrations = [];
  for (const { table, columns } of schemaTables) {
    const existing = existingColumnsByTable.get(table);
    if (!existing) continue;
    for (const col of columns) {
      if (existing.has(col.name.toLowerCase())) continue;
      if (col.isPrimaryKey) {
        throw new Error(
          `Cannot auto-migrate missing PRIMARY KEY column '${table}.${col.name}' via ALTER TABLE ADD COLUMN.`
        );
      }
      if (col.isNotNull && !col.hasDefault) {
        throw new Error(
          `Cannot auto-migrate missing NOT NULL column '${table}.${col.name}' without a DEFAULT value.`
        );
      }
      const safeDef = col.isUnique
        ? col.definition.replace(/\s+\bUNIQUE\b/i, '').trim()
        : col.definition;
      migrations.push({
        table,
        column: col.name,
        strippedUnique: col.isUnique,
        sql: `ALTER TABLE ${table} ADD COLUMN ${col.name} ${safeDef};`,
      });
    }
  }
  return migrations;
}

export function ensureD1SchemaUpToDate({ targetArgs, schemaSql, dryRun = false, useRemote = false }) {
  const label = useRemote ? 'remote' : 'local';
  const schemaTables = parseSchemaTableColumns(schemaSql);

  if (!dryRun) {
    runCfWithRetry(['d1', 'raw', D1_ID, ...targetArgs, '--sql', schemaSql], {
      label: `D1 schema (${label})`,
    });
  }

  if (!schemaTables.length) return { applied: [] };

  const pragmaBatch = schemaTables.map(({ table }) => ({
    sql: `PRAGMA table_info(${table});`,
  }));
  const infoOut = runCfWithRetry(
    ['d1', 'raw', D1_ID, ...targetArgs, '--batch', JSON.stringify(pragmaBatch)],
    { label: `D1 table_info (${label})` }
  );
  const parsed = extractJsonFromOutput(infoOut);
  if (!Array.isArray(parsed) || parsed.length !== schemaTables.length) {
    throw new Error(`Unable to parse PRAGMA table_info results for D1 (${label}) auto-migration.`);
  }

  const existingColumnsByTable = new Map();
  for (let i = 0; i < schemaTables.length; i++) {
    const rows = parsed[i]?.results?.rows || [];
    if (!rows.length) continue;
    const cols = new Set(rows.map((r) => String(r[1] ?? '').toLowerCase()).filter(Boolean));
    existingColumnsByTable.set(schemaTables[i].table, cols);
  }

  const migrations = computeMissingColumnMigrations(schemaTables, existingColumnsByTable);
  if (!migrations.length) {
    return { applied: [] };
  }

  for (const mig of migrations) {
    console.log(
      `${dryRun ? '[dry-run] ' : ''}D1 migrate (${label}): ${mig.sql}${
        mig.strippedUnique ? ' (NOTE: UNIQUE stripped for SQLite ALTER TABLE compatibility)' : ''
      }`
    );
  }

  if (!dryRun) {
    const migBatch = migrations.map((m) => ({ sql: m.sql }));
    runCfWithRetry(['d1', 'raw', D1_ID, ...targetArgs, '--batch', JSON.stringify(migBatch)], {
      label: `D1 migrate (${label})`,
    });
  }

  return { applied: migrations };
}
