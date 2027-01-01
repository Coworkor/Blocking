/**
 * Pure domain CRUD store for MDX collections (`report` and `learn`).
 * Validates frontmatter, glossary `<Term>` references, MDX prose hazards,
 * and inbound references atomically before touching disk. Auto-syncs `catalog.ts`.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  CATALOG_PATH,
  GLOSSARY_PATH,
  LEARN_DIR,
  LIMITS,
  REPORTS_DIR,
  TRACK_ORDER,
} from '../lib/config.mjs';
import { listMdxFiles, parseFrontmatter } from '../lib/fs-utils.mjs';
import {
  findForbiddenUrls,
  findMdxProseHazards,
  hasUnconvertedMarkers,
  stripFencedCodeBlocks,
} from '../lib/markdown-checks.mjs';
import {
  LEARN_FRONTMATTER_ORDER,
  REPORT_FRONTMATTER_ORDER,
  convertManuscriptMarkersToMdx,
  ensureTermImport,
  serializeMdxDocument,
} from '../lib/frontmatter.mjs';
import { findInboundReferences } from '../lib/content-refs.mjs';
import { formatEntryLinks } from '../lib/inventory-index.mjs';
import { readExpectedCatalogData, renderCatalogTs } from '../commands/catalog.mjs';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function resolveMdxPaths(kind, opts = {}) {
  const reportsDir = opts.reportsDir ?? REPORTS_DIR;
  const learnDir = opts.learnDir ?? LEARN_DIR;
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;
  const catalogPath = opts.catalogPath ?? CATALOG_PATH;
  const targetDir = kind === 'report' ? reportsDir : learnDir;
  const keyOrder = kind === 'report' ? REPORT_FRONTMATTER_ORDER : LEARN_FRONTMATTER_ORDER;
  return { reportsDir, learnDir, glossaryPath, catalogPath, targetDir, keyOrder };
}

function loadGlossaryIds(glossaryPath) {
  if (!glossaryPath || !fs.existsSync(glossaryPath)) return new Set();
  const terms = JSON.parse(fs.readFileSync(glossaryPath, 'utf8'));
  return new Set(terms.map((t) => String(t.id)));
}

function extractHeadingsAndTerms(body) {
  const prose = stripFencedCodeBlocks(body);
  const headings = [];
  for (const line of prose.split(/\r?\n/)) {
    const m = line.match(/^(#{2,3})\s+(.+?)\s*$/);
    if (!m) continue;
    const text = m[2]
      .replace(/<Term\b[^>]*>([\s\S]*?)<\/Term>/gi, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();
    if (text) headings.push(text);
  }
  const termIds = new Set();
  for (const m of prose.matchAll(/<Term\s+id=["']([^"']+)["']/g)) {
    termIds.add(m[1]);
  }
  return { headings, termIds: [...termIds].sort() };
}

function validateMdxRecord(kind, slug, data, body, { glossaryIds, learnDir, force = false }) {
  const errors = [];
  if (!SLUG_RE.test(slug)) {
    errors.push(`Invalid slug '${slug}' (expected lowercase kebab-case).`);
  }

  if (kind === 'report') {
    for (const field of ['title', 'subtitle', 'category', 'readingTime', 'publishedAt']) {
      if (typeof data[field] !== 'string' || !data[field].trim()) {
        errors.push(`Report '${slug}' requires non-empty string '${field}'.`);
      }
    }
    if (typeof data.publishedAt === 'string' && !DATE_RE.test(data.publishedAt)) {
      errors.push(`Report '${slug}' publishedAt must be YYYY-MM-DD (got '${data.publishedAt}').`);
    }
    if (!Array.isArray(data.keyTakeaways) || data.keyTakeaways.length === 0 || data.keyTakeaways.some((t) => typeof t !== 'string' || !t.trim())) {
      errors.push(`Report '${slug}' requires non-empty string array 'keyTakeaways'.`);
    }
    if (!Array.isArray(data.metrics) || data.metrics.length === 0) {
      errors.push(`Report '${slug}' requires non-empty 'metrics' array.`);
    } else {
      for (const [idx, m] of data.metrics.entries()) {
        if (!m || typeof m !== 'object' || !m.label || m.value === undefined || !m.delta) {
          errors.push(`Report '${slug}' metrics[${idx}] must contain label, value, and delta.`);
          continue;
        }
        const label = String(m.label);
        const value = String(m.value);
        if (label.length > LIMITS.METRIC_LABEL_MAX) {
          errors.push(`Report '${slug}' metrics[${idx}].label exceeds ${LIMITS.METRIC_LABEL_MAX} chars (${label.length}).`);
        }
        if (value.length > LIMITS.METRIC_VALUE_MAX) {
          errors.push(`Report '${slug}' metrics[${idx}].value exceeds ${LIMITS.METRIC_VALUE_MAX} chars (${value.length}).`);
        }
      }
    }
  } else {
    for (const field of ['title', 'summary', 'duration']) {
      if (typeof data[field] !== 'string' || !data[field].trim()) {
        errors.push(`Learn guide '${slug}' requires non-empty string '${field}'.`);
      }
    }
    if (!Object.hasOwn(TRACK_ORDER, String(data.track))) {
      errors.push(`Learn guide '${slug}' track must be one of beginner|builder|skeptic (got '${data.track}').`);
    }
    if (!Number.isInteger(data.stepOrder) || data.stepOrder < 1) {
      errors.push(`Learn guide '${slug}' stepOrder must be a positive integer (got '${data.stepOrder}').`);
    }
    if (data.publishedAt !== undefined && data.publishedAt !== null && !DATE_RE.test(String(data.publishedAt))) {
      errors.push(`Learn guide '${slug}' publishedAt must be YYYY-MM-DD (got '${data.publishedAt}').`);
    }
    if (!force && Object.hasOwn(TRACK_ORDER, String(data.track)) && Number.isInteger(data.stepOrder)) {
      for (const other of listMdxFiles(learnDir)) {
        if (other.slug === slug) continue;
        const { data: oData } = parseFrontmatter(other.raw, other.file);
        if (String(oData.track) === String(data.track) && Number(oData.stepOrder) === Number(data.stepOrder)) {
          errors.push(
            `Learn step conflict: track '${data.track}' Step ${data.stepOrder} is already used by '${other.slug}' (pass --force to override).`
          );
        }
      }
    }
  }

  const proseHazards = findMdxProseHazards(body);
  for (const h of proseHazards) errors.push(`${kind} '${slug}' MDX hazard: ${h}`);
  if (hasUnconvertedMarkers(body)) {
    errors.push(`${kind} '${slug}' contains unconverted [[term-id|surface]] markers (pass --convert-markers).`);
  }
  for (const u of findForbiddenUrls(body)) {
    errors.push(`${kind} '${slug}': ${u}`);
  }
  if (glossaryIds.size > 0) {
    const prose = stripFencedCodeBlocks(body);
    for (const m of prose.matchAll(/<Term\s+id=["']([^"']+)["']/g)) {
      if (!glossaryIds.has(m[1])) {
        errors.push(`${kind} '${slug}' references unknown glossary term id '${m[1]}'.`);
      }
    }
  }

  if (errors.length) {
    throw new Error(errors.join('\n'));
  }
}

function syncCatalogIfEnabled({ autoCatalog = true, dryRun = false, reportsDir, learnDir, catalogPath }) {
  if (!autoCatalog) return { updated: false, path: catalogPath };
  const expected = readExpectedCatalogData({ reportsDir, learnDir, catalogPath });
  const rendered = renderCatalogTs(expected);
  const current = fs.existsSync(catalogPath) ? fs.readFileSync(catalogPath, 'utf8') : '';
  const catalogChanged = rendered !== current;

  if (!dryRun && catalogChanged) {
    fs.mkdirSync(path.dirname(catalogPath), { recursive: true });
    fs.writeFileSync(catalogPath, rendered, 'utf8');
  }
  return {
    updated: catalogChanged,
    path: catalogPath,
  };
}

function toRecordSummary(kind, slug, data, body) {
  const itemPath = kind === 'report' ? `/reports/${slug}/` : `/learn/${slug}/`;
  const { headings, termIds } = extractHeadingsAndTerms(body);
  const base = {
    type: kind,
    id: slug,
    slug,
    ...data,
    date: data.publishedAt ? String(data.publishedAt) : null,
    headings,
    termIds,
    path: itemPath,
    url: `https://blocking.net${itemPath}`,
  };
  return { ...base, ...formatEntryLinks(base) };
}

export function listMdxRecords(kind, filters = {}, opts = {}) {
  const { targetDir } = resolveMdxPaths(kind, opts);
  let items = listMdxFiles(targetDir).map((f) => {
    const { data, body } = parseFrontmatter(f.raw, f.file);
    return toRecordSummary(kind, f.slug, data, body);
  });

  if (filters.category) {
    const needle = String(filters.category).toLowerCase();
    items = items.filter((i) => String(i.category || '').toLowerCase().includes(needle));
  }
  if (filters.track && kind === 'learn') {
    const needle = String(filters.track).toLowerCase();
    items = items.filter((i) => String(i.track || '').toLowerCase() === needle);
  }
  if (filters.since) {
    items = items.filter((i) => i.date && i.date >= String(filters.since));
  }
  if (filters.until) {
    items = items.filter((i) => i.date && i.date <= String(filters.until));
  }
  if (filters.query) {
    const needle = String(filters.query).toLowerCase();
    items = items.filter((i) =>
      `${i.slug} ${i.title} ${i.category || ''} ${i.subtitle || ''} ${i.summary || ''} ${i.headings.join(' ')}`
        .toLowerCase()
        .includes(needle)
    );
  }

  const sort = String(filters.sort || (kind === 'learn' ? 'step' : 'date')).toLowerCase();
  const dir = filters.order ? (String(filters.order).toLowerCase() === 'asc' ? 1 : -1) : kind === 'learn' ? 1 : -1;
  items.sort((a, b) => {
    if (sort === 'date') {
      const cmp = (a.date || '').localeCompare(b.date || '');
      return cmp !== 0 ? cmp * dir : a.slug.localeCompare(b.slug);
    }
    if (sort === 'title') return String(a.title).localeCompare(String(b.title)) * dir;
    if (sort === 'slug') return a.slug.localeCompare(b.slug) * dir;
    if (sort === 'step' && kind === 'learn') {
      const tc = (TRACK_ORDER[a.track] ?? 99) - (TRACK_ORDER[b.track] ?? 99);
      if (tc !== 0) return tc;
      return (Number(a.stepOrder) - Number(b.stepOrder)) * dir || a.slug.localeCompare(b.slug);
    }
    return a.slug.localeCompare(b.slug);
  });

  const total = items.length;
  const offset = filters.offset && Number(filters.offset) > 0 ? Number(filters.offset) : 0;
  const limit = filters.limit && Number(filters.limit) > 0 ? Number(filters.limit) : null;
  const sliced = limit ? items.slice(offset, offset + limit) : items.slice(offset);
  return { total, items: sliced };
}

export function getMdxRecord(kind, slug, { includeBody = false, opts = {} } = {}) {
  const { targetDir } = resolveMdxPaths(kind, opts);
  const filePath = path.join(targetDir, `${slug}.mdx`);
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  const { data, body } = parseFrontmatter(raw, path.basename(filePath));
  const summary = toRecordSummary(kind, slug, data, body);
  const inboundRefs = findInboundReferences(kind, slug, opts);
  return {
    ...summary,
    filePath,
    inboundRefs,
    ...(includeBody ? { body: body.replace(/^\r?\n+/, '') } : {}),
  };
}

export function createMdxRecord(
  kind,
  payload,
  { dryRun = false, force = false, convertMarkers = false, autoCatalog = true, opts = {} } = {}
) {
  const { reportsDir, learnDir, glossaryPath, catalogPath, targetDir, keyOrder } = resolveMdxPaths(kind, opts);
  const slug = String(payload.slug || '').trim();
  if (!slug) throw new Error(`'slug' is required to create a ${kind}.`);

  const filePath = path.join(targetDir, `${slug}.mdx`);
  if (fs.existsSync(filePath) && !force) {
    throw new Error(`${kind} '${slug}' already exists at ${filePath} (use 'update' or pass --force).`);
  }

  const data = { ...payload };
  delete data.slug;
  delete data.body;
  if (kind === 'learn' && data.stepOrder !== undefined) {
    data.stepOrder = Number(data.stepOrder);
  }

  let body = String(payload.body ?? '');
  if (convertMarkers) body = convertManuscriptMarkersToMdx(body);
  body = ensureTermImport(body);

  const glossaryIds = loadGlossaryIds(glossaryPath);
  validateMdxRecord(kind, slug, data, body, { glossaryIds, learnDir, force });

  const content = serializeMdxDocument(data, body, keyOrder);
  if (!dryRun) {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
  }
  const catalog = syncCatalogIfEnabled({ autoCatalog, dryRun, reportsDir, learnDir, catalogPath });
  return {
    action: 'create',
    kind,
    slug,
    dryRun,
    filePath,
    catalogUpdated: catalog.updated,
    record: toRecordSummary(kind, slug, data, body),
  };
}

export function updateMdxRecord(
  kind,
  slug,
  patch,
  { dryRun = false, force = false, replaceBody = false, convertMarkers = false, autoCatalog = true, opts = {} } = {}
) {
  const { reportsDir, learnDir, glossaryPath, catalogPath, targetDir, keyOrder } = resolveMdxPaths(kind, opts);
  const filePath = path.join(targetDir, `${slug}.mdx`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`${kind} '${slug}' not found at ${filePath}.`);
  }
  if (patch.slug && patch.slug !== slug) {
    throw new Error(`Cannot mutate slug via update ('${slug}' -> '${patch.slug}'). Delete and recreate instead.`);
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const existing = parseFrontmatter(raw, path.basename(filePath));
  const nextData = { ...existing.data };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'slug' || k === 'body' || v === undefined) continue;
    nextData[k] = k === 'stepOrder' ? Number(v) : v;
  }

  let nextBody = replaceBody || patch.body !== undefined ? String(patch.body ?? '') : existing.body;
  if (convertMarkers) nextBody = convertManuscriptMarkersToMdx(nextBody);
  nextBody = ensureTermImport(nextBody);

  const glossaryIds = loadGlossaryIds(glossaryPath);
  validateMdxRecord(kind, slug, nextData, nextBody, { glossaryIds, learnDir, force });

  const content = serializeMdxDocument(nextData, nextBody, keyOrder);
  if (!dryRun) {
    fs.writeFileSync(filePath, content, 'utf8');
  }
  const catalog = syncCatalogIfEnabled({ autoCatalog, dryRun, reportsDir, learnDir, catalogPath });
  return {
    action: 'update',
    kind,
    slug,
    dryRun,
    filePath,
    catalogUpdated: catalog.updated,
    record: toRecordSummary(kind, slug, nextData, nextBody),
  };
}

export function deleteMdxRecord(
  kind,
  slug,
  { dryRun = false, force = false, reindex = false, autoCatalog = true, opts = {} } = {}
) {
  const { reportsDir, learnDir, catalogPath, targetDir } = resolveMdxPaths(kind, opts);
  const filePath = path.join(targetDir, `${slug}.mdx`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`${kind} '${slug}' not found at ${filePath}.`);
  }

  const inboundRefs = findInboundReferences(kind, slug, opts);
  if (inboundRefs.articleRefs.length > 0 && !force) {
    const refs = inboundRefs.articleRefs.map((r) => `[${r.type}] ${r.slug} (${r.path})`).join(', ');
    throw new Error(
      `Refusing to delete ${kind} '${slug}' — still referenced by ${inboundRefs.articleRefs.length} item(s): ${refs}. Update references or pass --force.`
    );
  }

  const { data: deletedData } = parseFrontmatter(fs.readFileSync(filePath, 'utf8'), path.basename(filePath));
  if (!dryRun) {
    fs.unlinkSync(filePath);
  }

  const reindexed = [];
  if (kind === 'learn' && reindex) {
    const remaining = listMdxFiles(learnDir)
      .filter((f) => f.slug !== slug)
      .map((f) => {
        const parsed = parseFrontmatter(f.raw, f.file);
        return { ...f, ...parsed };
      })
      .filter((f) => String(f.data.track) === String(deletedData.track))
      .sort((a, b) => Number(a.data.stepOrder) - Number(b.data.stepOrder) || a.slug.localeCompare(b.slug));

    for (let i = 0; i < remaining.length; i++) {
      const targetStep = i + 1;
      const item = remaining[i];
      if (Number(item.data.stepOrder) !== targetStep) {
        const oldStep = Number(item.data.stepOrder);
        const updatedData = { ...item.data, stepOrder: targetStep };
        if (!dryRun) {
          fs.writeFileSync(item.fullPath, serializeMdxDocument(updatedData, item.body, LEARN_FRONTMATTER_ORDER), 'utf8');
        }
        reindexed.push({ slug: item.slug, from: oldStep, to: targetStep });
      }
    }
  }

  const catalog = syncCatalogIfEnabled({ autoCatalog, dryRun, reportsDir, learnDir, catalogPath });
  return {
    action: 'delete',
    kind,
    slug,
    dryRun,
    removedFiles: [filePath],
    reindexed,
    catalogUpdated: catalog.updated,
    inboundRefs,
  };
}
