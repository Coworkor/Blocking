import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DATA_DIR, GLOSSARY_PATH, RELEASES_DIR, ROOT } from './config.mjs';

export function findExecutable(candidates) {
  for (const cand of candidates) {
    if (cand.startsWith('/') && fs.existsSync(cand)) return cand;
    const res = spawnSync('which', [cand], { encoding: 'utf8' });
    if (res.status === 0 && res.stdout.trim()) return res.stdout.trim();
  }
  return null;
}

export function listMdxFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.mdx'))
    .sort()
    .map((file) => ({
      slug: file.replace(/\.mdx$/, ''),
      file,
      fullPath: path.join(dir, file),
      raw: fs.readFileSync(path.join(dir, file), 'utf8'),
    }));
}

export function parseFrontmatter(raw, label) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) throw new Error(`Missing YAML frontmatter block in ${label}`);
  const fmLines = m[1].split(/\r?\n/);
  const data = {};
  for (const line of fmLines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const sep = line.indexOf(':');
    if (sep === -1) throw new Error(`Malformed frontmatter line in ${label}: ${line}`);
    const key = line.slice(0, sep).trim();
    const rawVal = line.slice(sep + 1).trim();
    if (rawVal.startsWith('[') || rawVal.startsWith('{') || rawVal.startsWith('"')) {
      data[key] = JSON.parse(rawVal);
    } else if (/^-?\d+(\.\d+)?$/.test(rawVal)) {
      data[key] = Number(rawVal);
    } else if (rawVal === 'true' || rawVal === 'false') {
      data[key] = rawVal === 'true';
    } else if (rawVal.startsWith("'") && rawVal.endsWith("'")) {
      data[key] = rawVal.slice(1, -1).replace(/''/g, "'");
    } else {
      data[key] = rawVal;
    }
  }
  return { data, body: m[2] };
}

export function loadGlossary() {
  const terms = JSON.parse(fs.readFileSync(GLOSSARY_PATH, 'utf8'));
  const byId = new Map(terms.map((t) => [t.id, t]));
  return { terms, byId };
}

export function walkFiles(dir, exts, excludeDirs = new Set()) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!excludeDirs.has(entry.name)) out.push(...walkFiles(full, exts, excludeDirs));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      out.push(full);
    }
  }
  return out;
}

export function writeGuarded(targetPath, content, force = false) {
  if (fs.existsSync(targetPath) && !force) {
    throw new Error(`Refusing to overwrite existing file (pass --force): ${targetPath}`);
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, content, 'utf8');
  console.log(`Created ${path.relative(ROOT, targetPath)}`);
}

export function findLatestEditorialJson(dateFlag) {
  if (typeof dateFlag === 'string') {
    const exact = path.join(DATA_DIR, `editorial-${dateFlag}.json`);
    if (!fs.existsSync(exact)) throw new Error(`Not found: ${exact}`);
    return exact;
  }
  const candidates = fs
    .readdirSync(DATA_DIR)
    .filter((f) => /^editorial-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .reverse();
  return candidates.length ? path.join(DATA_DIR, candidates[0]) : null;
}

export function loadFactLedger(releaseDate) {
  if (!releaseDate) return null;
  const ledgerPath = path.join(RELEASES_DIR, releaseDate, 'fact-ledger.json');
  if (!fs.existsSync(ledgerPath)) return null;
  return {
    path: ledgerPath,
    data: JSON.parse(fs.readFileSync(ledgerPath, 'utf8')),
  };
}
