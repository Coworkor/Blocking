import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCHEMA_SQL_PATH } from '../scripts/editorial/lib/config.mjs';
import {
  computeMissingColumnMigrations,
  parseSchemaTableColumns,
  splitSchemaSqlStatements,
} from '../scripts/editorial/lib/d1-migrate.mjs';
import { buildD1BatchStatements } from '../scripts/editorial/commands/sync.mjs';
import {
  computeReleaseDiff,
  renderReleaseNotesMarkdown,
} from '../scripts/editorial/lib/release-notes.mjs';
import { parseDeployedVersionId } from '../scripts/editorial/lib/release-checks.mjs';

describe('d1-migrate', () => {
  it('parses real schema.sql and computes idempotent ADD COLUMN migrations', () => {
    const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
    const tables = parseSchemaTableColumns(schemaSql);
    assert.equal(tables.length, 7);
    const roastTable = tables.find((t) => t.table === 'roast_signals');
    assert.ok(roastTable);
    assert.ok(roastTable.columns.some((c) => c.name === 'caption'));
    assert.ok(roastTable.columns.some((c) => c.name === 'origin'));
    assert.ok(roastTable.columns.some((c) => c.name === 'source_x_urls'));

    // Simulate legacy roast_signals missing `caption`
    const legacyCols = new Map([
      [
        'roast_signals',
        new Set(roastTable.columns.filter((c) => c.name !== 'caption').map((c) => c.name)),
      ],
    ]);
    const migrations = computeMissingColumnMigrations(tables, legacyCols);
    assert.equal(migrations.length, 1);
    assert.equal(migrations[0].sql, 'ALTER TABLE roast_signals ADD COLUMN caption TEXT;');

    // Already up-to-date returns []
    const currentCols = new Map([
      ['roast_signals', new Set(roastTable.columns.map((c) => c.name))],
    ]);
    assert.deepEqual(computeMissingColumnMigrations(tables, currentCols), []);

    // Unsafe NOT NULL without DEFAULT throws clearly
    const unsafeTables = parseSchemaTableColumns(
      'CREATE TABLE IF NOT EXISTS demo (id TEXT PRIMARY KEY, required_col TEXT NOT NULL);'
    );
    assert.throws(
      () => computeMissingColumnMigrations(unsafeTables, new Map([['demo', new Set(['id'])]])),
      /without a DEFAULT/
    );
  });

  it('splits real schema.sql into CREATE TABLE and post-migration index phases and emits migrations for is_listed/tier1_count/refund_count', () => {
    const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
    const { createTableSqls, postMigrateSqls } = splitSchemaSqlStatements(schemaSql);
    assert.equal(createTableSqls.length, 7);
    assert.ok(createTableSqls.every((s) => /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/i.test(s)));
    assert.equal(postMigrateSqls.length, 9);
    assert.ok(postMigrateSqls.every((s) => /^CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\b/i.test(s)));
    assert.ok(postMigrateSqls.some((s) => s.includes('idx_briefs_listed_created')));
    assert.ok(postMigrateSqls.some((s) => s.includes('idx_briefs_query_norm')));
    assert.ok(postMigrateSqls.some((s) => s.includes('idx_sessions_user')));
    assert.equal(createTableSqls.some((s) => s.includes('idx_briefs_listed_created')), false);

    // Simulate legacy D1 missing research_briefs.is_listed and usage_quotas.tier1_count/refund_count
    const tables = parseSchemaTableColumns(schemaSql);
    const briefsTable = tables.find((t) => t.table === 'research_briefs');
    const quotasTable = tables.find((t) => t.table === 'usage_quotas');
    assert.ok(briefsTable && quotasTable);

    const legacyCols = new Map([
      [
        'research_briefs',
        new Set(briefsTable.columns.filter((c) => c.name !== 'is_listed').map((c) => c.name)),
      ],
      [
        'usage_quotas',
        new Set(
          quotasTable.columns
            .filter((c) => c.name !== 'tier1_count' && c.name !== 'refund_count')
            .map((c) => c.name)
        ),
      ],
    ]);

    const migrations = computeMissingColumnMigrations(tables, legacyCols);
    assert.deepEqual(
      migrations.map((m) => m.sql),
      [
        'ALTER TABLE research_briefs ADD COLUMN is_listed INTEGER NOT NULL DEFAULT 1;',
        'ALTER TABLE usage_quotas ADD COLUMN tier1_count INTEGER NOT NULL DEFAULT 0;',
        'ALTER TABLE usage_quotas ADD COLUMN refund_count INTEGER NOT NULL DEFAULT 0;',
      ]
    );
  });

  it('sync buildD1BatchStatements avoids literal "null" for nullable mediaR2Key and tags editorial origin', () => {
    const stmts = buildD1BatchStatements(
      [
        {
          id: 'r1',
          slug: 's1',
          title: 'T',
          kicker: 'K',
          roastBody: 'B',
          verdictStamp: 'CERTIFIED VAPOR',
          xHeatScore: 80,
          caption: null,
          cartoonPrompt: 'P',
          mediaR2Key: null,
          sourceXUrls: [],
          status: 'published',
          publishedAt: '2026-12-25',
        },
      ],
      [
        {
          id: 'b1',
          slug: 'bs1',
          query: 'Virtuals Audit',
          topicTag: 'AI',
          verdictBadge: 'MIXED EXECUTION',
          summaryMd: 'S',
          xSentimentScore: 50,
          keyRisks: [],
          telemetry: {},
          isPublic: true,
          isListed: true,
          authorUserId: null,
          createdAt: '2026-12-25',
        },
      ]
    );
    assert.equal(stmts[0].params.includes('null'), false);
    assert.ok(stmts[0].sql.includes("NULLIF(?, '')"));
    assert.ok(stmts[0].sql.includes("'editorial'"));
    assert.equal(stmts[1].params[3], 'virtuals audit');
    assert.equal(stmts[1].params.includes('null'), false);
  });
});

describe('release-notes (isolated fixture)', () => {
  it('diffs collections accurately and renders structured release notes markdown', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blocking-notes-'));
    const reportsDir = path.join(root, 'reports');
    const learnDir = path.join(root, 'learn');
    const dataDir = path.join(root, 'data');
    const releasesDir = path.join(root, 'releases');
    const glossaryPath = path.join(root, 'terms.json');
    for (const d of [reportsDir, learnDir, dataDir, path.join(releasesDir, '2026-12-25')]) {
      fs.mkdirSync(d, { recursive: true });
    }

    try {
      fs.writeFileSync(
        path.join(reportsDir, 'old-report.mdx'),
        '---\ntitle: "Old Report"\ncategory: "AI"\nreadingTime: "5 min read"\npublishedAt: "2026-12-22"\nkeyTakeaways: ["a"]\nmetrics: [{"label":"x","value":"1","delta":"d"}]\n---\n\nBody\n'
      );
      fs.writeFileSync(
        path.join(reportsDir, 'new-report.mdx'),
        '---\ntitle: "New Report"\ncategory: "PQC"\nreadingTime: "10 min read"\npublishedAt: "2026-12-25"\nkeyTakeaways: ["a"]\nmetrics: [{"label":"x","value":"1","delta":"d"}]\n---\n\nBody\n'
      );
      fs.writeFileSync(
        path.join(learnDir, 'new-guide.mdx'),
        '---\ntitle: "New Guide"\ntrack: "skeptic"\nstepOrder: 5\nsummary: "S"\nduration: "8 min"\npublishedAt: "2026-12-25"\n---\n\nBody\n'
      );
      fs.writeFileSync(
        path.join(dataDir, 'editorial-2026-12-22.json'),
        JSON.stringify({
          releaseDate: '2026-12-22',
          roastSignals: [
            { slug: 'kept', title: 'Kept', verdictStamp: 'SHIPPING CODE', xHeatScore: 80, caption: 'Old cap', roastBody: 'B', sourceXUrls: [] },
            { slug: 'gone', title: 'Gone', verdictStamp: 'CERTIFIED VAPOR', xHeatScore: 70, caption: 'G', roastBody: 'B', sourceXUrls: [] },
          ],
          researchBriefs: [],
        })
      );
      fs.writeFileSync(
        path.join(dataDir, 'editorial-2026-12-25.json'),
        JSON.stringify({
          releaseDate: '2026-12-25',
          roastSignals: [
            { slug: 'kept', title: 'Kept', verdictStamp: 'SHIPPING CODE', xHeatScore: 80, caption: 'New cap', roastBody: 'B', sourceXUrls: [] },
            { slug: 'added', title: 'Added', verdictStamp: 'INFRASTRUCTURE COPE', xHeatScore: 95, caption: 'A', roastBody: 'B', sourceXUrls: [] },
          ],
          researchBriefs: [
            { slug: 'b1', query: 'Brief One', topicTag: 'AI', verdictBadge: 'STRUCTURAL RISK', xSentimentScore: 30, summaryMd: 'S', keyRisks: ['R'], telemetry: { sources: ['x'] } },
          ],
        })
      );
      fs.writeFileSync(
        path.join(releasesDir, '2026-12-25', 'direction-a.json'),
        JSON.stringify({
          glossaryAdditions: [{ id: 'new-term', term: 'New Term', category: 'AI Agents' }],
        })
      );
      fs.writeFileSync(
        glossaryPath,
        JSON.stringify([{ id: 'new-term', term: 'New Term', category: 'AI Agents', plain_english: 'p', cynics_translation: 'c', related: [] }])
      );

      const diff = computeReleaseDiff({
        date: '2026-12-25',
        opts: { reportsDir, learnDir, glossaryPath, dataDir, releasesDir },
      });
      assert.equal(diff.prevReleaseDate, '2026-12-22');
      assert.equal(diff.reports.added.length, 1);
      assert.equal(diff.learn.added.length, 1);
      assert.equal(diff.roasts.added.length, 1);
      assert.equal(diff.roasts.updated.length, 1);
      assert.equal(diff.roasts.removed.length, 1);
      assert.equal(diff.briefs.added.length, 1);
      assert.equal(diff.glossary.added.length, 1);

      const md = renderReleaseNotesMarkdown(diff, {
        workerVersionId: 'abc12345-0000-0000-0000-000000000000',
        gitCommit: '79abcda',
      });
      assert.match(md, /# BLOCKING Release 2026-12-25/);
      assert.match(md, /abc12345-0000-0000-0000-000000000000/);
      assert.match(md, /Ready-to-Post Social Dispatch/);
      assert.match(md, /\[New Report\]\(https:\/\/blocking\.net\/reports\/new-report\/\)/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('release-checks', () => {
  it('extracts deployed Worker Version ID from cf deploy output', () => {
    assert.equal(
      parseDeployedVersionId('  Deployed blocking-net triggers\n  Current Version ID: 7856d1c8-3e74-4060-a3e8-c4981d14c498\n◆ Deploy complete'),
      '7856d1c8-3e74-4060-a3e8-c4981d14c498'
    );
    assert.equal(parseDeployedVersionId('no version here'), null);
  });
});

describe('editorial:notes & editorial:release CLI (live repo smoke tests)', () => {
  const cli = path.join(process.cwd(), 'scripts/editorial-cli.mjs');

  it('computes 2026-12-25 diff, runs dry-run plan, and displays help cleanly', () => {
    const notesRes = spawnSync('node', [cli, 'notes', '--date', '2026-12-25', '--json'], { encoding: 'utf8' });
    assert.equal(notesRes.status, 0, notesRes.stderr);
    const diff = JSON.parse(notesRes.stdout);
    assert.equal(diff.prevReleaseDate, '2026-12-22');
    assert.ok(diff.reports.added.length >= 1);
    assert.ok(diff.learn.added.length >= 1);
    assert.ok(diff.roasts.added.length >= 4);
    assert.ok(diff.briefs.added.length >= 4);
    assert.ok(diff.glossary.added.length >= 4);

    const dryRes = spawnSync('node', [cli, 'release', '--date', '2026-12-25', '--dry-run'], { encoding: 'utf8' });
    assert.equal(dryRes.status, 0, dryRes.stderr);
    assert.match(dryRes.stdout, /DRY-RUN.*BLOCKING Release Plan/);
    assert.match(dryRes.stdout, /Local D1\/R2 sync/);
    assert.match(dryRes.stdout, /Local D1\/R2 smoke check/);

    const drySkipMedia = spawnSync(
      'node',
      [cli, 'release', '--date', '2026-12-25', '--dry-run', '--skip-media'],
      { encoding: 'utf8' }
    );
    assert.equal(drySkipMedia.status, 0, drySkipMedia.stderr);
    assert.match(drySkipMedia.stdout, /Local D1 sync/);
    assert.match(drySkipMedia.stdout, /Local D1 smoke check/);

    const helpRes = spawnSync('node', [cli, 'release', '--help'], { encoding: 'utf8' });
    assert.equal(helpRes.status, 0, helpRes.stderr);
    assert.match(helpRes.stdout, /editorial:release/);
  });
});
