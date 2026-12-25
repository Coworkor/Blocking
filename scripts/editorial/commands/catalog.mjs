import fs from 'node:fs';
import { CATALOG_PATH, LEARN_DIR, REPORTS_DIR, TRACK_ORDER } from '../lib/config.mjs';
import { listMdxFiles, parseFrontmatter } from '../lib/fs-utils.mjs';

export function readExpectedCatalogData(opts = {}) {
  const reportsDir = opts.reportsDir ?? REPORTS_DIR;
  const learnDir = opts.learnDir ?? LEARN_DIR;
  const catalogPath = opts.catalogPath ?? CATALOG_PATH;
  const existingOrder = new Map();
  if (fs.existsSync(catalogPath)) {
    const current = fs.readFileSync(catalogPath, 'utf8');
    const matches = [...current.matchAll(/slug:\s*'([^']+)'/g)].map((m) => m[1]);
    matches.forEach((slug, idx) => existingOrder.set(slug, idx));
  }

  const reports = listMdxFiles(reportsDir).map((entry) => {
    const { data } = parseFrontmatter(entry.raw, entry.file);
    return {
      slug: entry.slug,
      title: String(data.title),
      category: String(data.category),
      readingTime: String(data.readingTime),
      publishedAt: String(data.publishedAt),
      url: `https://blocking.net/reports/${entry.slug}/`,
    };
  });
  reports.sort((a, b) => {
    const d = b.publishedAt.localeCompare(a.publishedAt);
    if (d !== 0) return d;
    const ai = existingOrder.get(a.slug) ?? Number.MAX_SAFE_INTEGER;
    const bi = existingOrder.get(b.slug) ?? Number.MAX_SAFE_INTEGER;
    return ai !== bi ? ai - bi : a.slug.localeCompare(b.slug);
  });

  const learn = listMdxFiles(learnDir).map((entry) => {
    const { data } = parseFrontmatter(entry.raw, entry.file);
    return {
      slug: entry.slug,
      track: String(data.track),
      stepOrder: Number(data.stepOrder),
      title: String(data.title),
      ...(data.publishedAt ? { publishedAt: String(data.publishedAt) } : {}),
      url: `https://blocking.net/learn/${entry.slug}/`,
    };
  });
  learn.sort((a, b) => {
    const tc = (TRACK_ORDER[a.track] ?? 99) - (TRACK_ORDER[b.track] ?? 99);
    if (tc !== 0) return tc;
    if (a.stepOrder !== b.stepOrder) return a.stepOrder - b.stepOrder;
    return a.slug.localeCompare(b.slug);
  });

  return { reports, learn };
}

function sq(str) {
  return str.includes("'") ? JSON.stringify(str) : `'${str}'`;
}

export function renderCatalogTs({ reports, learn }) {
  const reportLines = reports.map(
    (r) => `  {
    slug: ${sq(r.slug)},
    title: ${sq(r.title)},
    category: ${sq(r.category)},
    readingTime: ${sq(r.readingTime)},
    publishedAt: ${sq(r.publishedAt)},
    url: ${sq(r.url)},
  },`
  );

  const learnLines = learn.map((l) => {
    const pub = l.publishedAt ? `, publishedAt: ${sq(l.publishedAt)}` : '';
    return `  { slug: ${sq(l.slug)}, track: ${sq(l.track)}, stepOrder: ${l.stepOrder}, title: ${sq(l.title)}${pub}, url: ${sq(l.url)} },`;
  });

  return `export interface ReportCatalogItem {
  slug: string;
  title: string;
  category: string;
  readingTime: string;
  publishedAt: string;
  url: string;
}

export interface LearnCatalogItem {
  slug: string;
  track: 'beginner' | 'builder' | 'skeptic';
  stepOrder: number;
  title: string;
  url: string;
  publishedAt?: string;
}

export const REPORT_CATALOG: readonly ReportCatalogItem[] = [
${reportLines.join('\n')}
];

export const LEARN_CATALOG: readonly LearnCatalogItem[] = [
${learnLines.join('\n')}
];
`;
}

function parseCatalogArray(catalogRaw, exportName) {
  const startMatch = catalogRaw.match(
    new RegExp(`export\\s+const\\s+${exportName}[^=]*=\\s*\\[([\\s\\S]*?)\\n\\];`)
  );
  if (!startMatch) return null;
  const block = startMatch[1];
  const entries = new Map();
  const objMatches = block.matchAll(/\{([\s\S]*?)\}/g);
  for (const m of objMatches) {
    const body = m[1];
    const obj = {};
    const fieldRe = /(\w+):\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|(\d+))/g;
    let fm;
    while ((fm = fieldRe.exec(body)) !== null) {
      const k = fm[1];
      if (fm[2] !== undefined) obj[k] = JSON.parse(`"${fm[2]}"`);
      else if (fm[3] !== undefined) obj[k] = fm[3].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      else obj[k] = Number(fm[4]);
    }
    if (obj.slug) entries.set(String(obj.slug), obj);
  }
  return entries;
}

export function checkCatalogParity(expected, catalogRaw) {
  const errors = [];
  const reportEntries = parseCatalogArray(catalogRaw, 'REPORT_CATALOG');
  const learnEntries = parseCatalogArray(catalogRaw, 'LEARN_CATALOG');

  if (!reportEntries) {
    errors.push('src/data/catalog.ts missing parseable REPORT_CATALOG array');
    return errors;
  }
  if (!learnEntries) {
    errors.push('src/data/catalog.ts missing parseable LEARN_CATALOG array');
    return errors;
  }

  for (const r of expected.reports) {
    const entry = reportEntries.get(r.slug);
    if (!entry) {
      errors.push(`REPORT_CATALOG missing report slug: ${r.slug}`);
      continue;
    }
    for (const field of ['title', 'category', 'readingTime', 'publishedAt']) {
      if (entry[field] !== r[field]) {
        errors.push(
          `REPORT_CATALOG '${r.slug}' ${field} mismatch (catalog=${JSON.stringify(entry[field])}, mdx=${JSON.stringify(r[field])})`
        );
      }
    }
  }
  for (const slug of reportEntries.keys()) {
    if (!expected.reports.some((r) => r.slug === slug)) {
      errors.push(`REPORT_CATALOG references missing report MDX slug: ${slug}`);
    }
  }

  for (const l of expected.learn) {
    const entry = learnEntries.get(l.slug);
    if (!entry) {
      errors.push(`LEARN_CATALOG missing learn slug: ${l.slug}`);
      continue;
    }
    for (const field of ['track', 'stepOrder', 'title']) {
      if (entry[field] !== l[field]) {
        errors.push(
          `LEARN_CATALOG '${l.slug}' ${field} mismatch (catalog=${JSON.stringify(entry[field])}, mdx=${JSON.stringify(l[field])})`
        );
      }
    }
    if (l.publishedAt && entry.publishedAt !== l.publishedAt) {
      errors.push(
        `LEARN_CATALOG '${l.slug}' publishedAt mismatch (catalog=${JSON.stringify(entry.publishedAt)}, mdx=${JSON.stringify(l.publishedAt)})`
      );
    }
  }
  for (const slug of learnEntries.keys()) {
    if (!expected.learn.some((l) => l.slug === slug)) {
      errors.push(`LEARN_CATALOG references missing learn MDX slug: ${slug}`);
    }
  }

  return errors;
}

export function cmdSyncCatalog(flags) {
  const write = Boolean(flags.write);
  const expected = readExpectedCatalogData();
  const rendered = renderCatalogTs(expected);
  const current = fs.existsSync(CATALOG_PATH) ? fs.readFileSync(CATALOG_PATH, 'utf8') : '';

  if (write) {
    fs.writeFileSync(CATALOG_PATH, rendered, 'utf8');
    console.log(
      `Updated src/data/catalog.ts (${expected.reports.length} reports, ${expected.learn.length} learn guides).`
    );
    return;
  }

  if (rendered.trim() === current.trim()) {
    console.log(`catalog.ts is in exact parity (${expected.reports.length} reports, ${expected.learn.length} learn).`);
  } else {
    console.log('catalog.ts formatting differs; checking semantic parity...');
    const errs = checkCatalogParity(expected, current);
    if (errs.length) {
      for (const e of errs) console.error(` - ${e}`);
      process.exit(1);
    }
    console.log('Semantic parity OK (pass --write to rewrite formatting cleanly).');
  }
}
