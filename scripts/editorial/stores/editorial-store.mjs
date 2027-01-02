/**
 * Pure domain CRUD store for per-slug JSON collections:
 *   - Roasts: `src/content/roasts/<slug>.json`
 *   - Briefs: `src/content/briefs/<slug>.json`
 *
 * Single Source of Truth (no date-batch bundles or carryforward shards).
 * Supports `roast-caption.ts` fallback syncing, optional cartoon cleanup,
 * plain-JSX leak validation, glossary validation, and inbound delete guards.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  BRIEFS_DIR,
  BRIEF_VERDICTS,
  GLOSSARY_PATH,
  LIMITS,
  ROASTS_DIR,
  ROAST_STAMPS,
  ROOT,
} from '../lib/config.mjs';
import { listJsonFiles } from '../lib/fs-utils.mjs';
import {
  findForbiddenUrls,
  findPlainJsxMarkdownLeaks,
  hasUnconvertedMarkers,
} from '../lib/markdown-checks.mjs';
import {
  DEFAULT_ROAST_CAPTION_PATH,
  convertManuscriptMarkersToBriefMd,
  removeRoastCaptionFallback,
  syncRoastCaptionFallback,
} from '../lib/frontmatter.mjs';
import { findInboundReferences } from '../lib/content-refs.mjs';
import { formatEntryLinks } from '../lib/inventory-index.mjs';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function resolveStoreContext(kind, opts = {}) {
  const roastsDir = opts.roastsDir ?? ROASTS_DIR;
  const briefsDir = opts.briefsDir ?? BRIEFS_DIR;
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;
  const captionPath = opts.captionPath ?? DEFAULT_ROAST_CAPTION_PATH;
  const imagesDir = opts.imagesDir ?? path.join(ROOT, 'public/images');
  const dir = kind === 'roast' ? roastsDir : briefsDir;
  return { dir, roastsDir, briefsDir, glossaryPath, captionPath, imagesDir };
}

function loadGlossaryIds(glossaryPath) {
  if (!glossaryPath || !fs.existsSync(glossaryPath)) return new Set();
  const terms = JSON.parse(fs.readFileSync(glossaryPath, 'utf8'));
  return new Set(terms.map((t) => String(t.id)));
}

function normalizeCartoonPrompt(rawPrompt) {
  if (rawPrompt && typeof rawPrompt === 'object' && !Array.isArray(rawPrompt)) {
    return rawPrompt;
  }
  if (typeof rawPrompt === 'string') {
    const trimmed = rawPrompt.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch {
        // leave as string
      }
    }
    return trimmed;
  }
  return '';
}

function validateRoast(record, { imagesDir }) {
  const errors = [];
  const warnings = [];
  if (!SLUG_RE.test(String(record.slug || ''))) {
    errors.push(`Invalid roast slug '${record.slug}' (expected lowercase kebab-case).`);
  }
  for (const field of ['id', 'title', 'kicker', 'roastBody', 'verdictStamp', 'caption']) {
    if (typeof record[field] !== 'string' || !record[field].trim()) {
      errors.push(`Roast '${record.slug || record.id}' requires non-empty string '${field}'.`);
    }
  }
  if (!Number.isInteger(record.xHeatScore) || record.xHeatScore < 0 || record.xHeatScore > 100) {
    errors.push(`Roast '${record.slug}' xHeatScore must be integer 0..100.`);
  }
  if (typeof record.roastBody === 'string') {
    const leaks = findPlainJsxMarkdownLeaks(record.roastBody);
    if (leaks.length) errors.push(`Roast '${record.slug}' roastBody plain-JSX leak: ${leaks.join(', ')}.`);
    for (const u of findForbiddenUrls(`${record.roastBody} ${(record.sourceXUrls || []).join(' ')}`)) {
      errors.push(`Roast '${record.slug}': ${u}`);
    }
  }
  if (typeof record.caption === 'string') {
    const cap = record.caption.trim();
    if (cap.length > LIMITS.CAPTION_WARN_MAX) {
      warnings.push(`Roast '${record.slug}' caption exceeds ${LIMITS.CAPTION_WARN_MAX} chars (${cap.length}).`);
    }
    const leaks = findPlainJsxMarkdownLeaks(cap);
    if (leaks.length) errors.push(`Roast '${record.slug}' caption plain-JSX leak: ${leaks.join(', ')}.`);
    for (const u of findForbiddenUrls(cap)) errors.push(`Roast '${record.slug}' caption: ${u}`);
  }
  if (!ROAST_STAMPS.has(String(record.verdictStamp || '').toUpperCase())) {
    warnings.push(`Roast '${record.slug}' uses non-standard verdictStamp '${record.verdictStamp}'.`);
  }
  if (record.mediaR2Key && !fs.existsSync(path.join(imagesDir, record.mediaR2Key))) {
    warnings.push(`Cartoon image file not yet on disk: public/images/${record.mediaR2Key}`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
  return warnings;
}

function validateBrief(record, { glossaryIds }) {
  const errors = [];
  const warnings = [];
  if (!SLUG_RE.test(String(record.slug || ''))) {
    errors.push(`Invalid brief slug '${record.slug}' (expected lowercase kebab-case).`);
  }
  for (const field of ['id', 'query', 'topicTag', 'verdictBadge', 'summaryMd']) {
    if (typeof record[field] !== 'string' || !record[field].trim()) {
      errors.push(`Brief '${record.slug || record.id}' requires non-empty string '${field}'.`);
    }
  }
  if (!Number.isInteger(record.xSentimentScore) || record.xSentimentScore < 0 || record.xSentimentScore > 100) {
    errors.push(`Brief '${record.slug}' xSentimentScore must be integer 0..100.`);
  }
  if (!Array.isArray(record.keyRisks) || record.keyRisks.length === 0) {
    errors.push(`Brief '${record.slug}' requires non-empty 'keyRisks' array.`);
  } else {
    for (const risk of record.keyRisks) {
      const leaks = findPlainJsxMarkdownLeaks(risk);
      if (leaks.length) errors.push(`Brief '${record.slug}' keyRisks plain-JSX leak: ${leaks.join(', ')}.`);
      for (const u of findForbiddenUrls(String(risk || ''))) errors.push(`Brief '${record.slug}' keyRisks: ${u}`);
    }
  }
  const sources = record.telemetry?.sources;
  if (!Array.isArray(sources) || sources.length === 0) {
    errors.push(`Brief '${record.slug}' requires non-empty 'telemetry.sources' array.`);
  } else {
    for (const src of sources) {
      const leaks = findPlainJsxMarkdownLeaks(src);
      if (leaks.length) errors.push(`Brief '${record.slug}' telemetry.sources plain-JSX leak: ${leaks.join(', ')}.`);
      for (const u of findForbiddenUrls(String(src || ''))) errors.push(`Brief '${record.slug}' telemetry.sources: ${u}`);
    }
  }
  if (typeof record.summaryMd === 'string') {
    if (hasUnconvertedMarkers(record.summaryMd)) {
      errors.push(`Brief '${record.slug}' summaryMd contains unconverted [[term-id|surface]] markers (pass --convert-markers).`);
    }
    if (/<Term\b/i.test(record.summaryMd)) {
      errors.push(`Brief '${record.slug}' summaryMd contains raw <Term> JSX (use [label](/glossary/#id)).`);
    }
    for (const u of findForbiddenUrls(record.summaryMd)) errors.push(`Brief '${record.slug}': ${u}`);
    if (glossaryIds.size > 0) {
      for (const m of record.summaryMd.matchAll(/\/glossary\/#([a-z0-9-]+)/gi)) {
        if (!glossaryIds.has(m[1].toLowerCase())) {
          errors.push(`Brief '${record.slug}' links to unknown glossary id '${m[1]}'.`);
        }
      }
    }
  }
  if (!BRIEF_VERDICTS.has(String(record.verdictBadge || '').toUpperCase())) {
    warnings.push(`Brief '${record.slug}' uses non-standard verdictBadge '${record.verdictBadge}'.`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
  return warnings;
}

function decorateRecord(kind, record, filePath = null) {
  const itemPath = kind === 'roast' ? `/signals/${record.slug}` : `/briefs/${record.slug}`;
  const title = kind === 'roast' ? record.title : record.query;
  const dateRaw = kind === 'roast' ? record.publishedAt : record.createdAt;
  const base = {
    type: kind,
    ...record,
    title,
    date: typeof dateRaw === 'string' ? dateRaw.slice(0, 10) : null,
    path: itemPath,
    url: `https://blocking.net${itemPath}`,
    ...(filePath ? { filePath } : {}),
  };
  return { ...base, ...formatEntryLinks(base) };
}

function findEntry(slugOrId, dir) {
  const files = listJsonFiles(dir);
  return files.find((f) => f.slug === slugOrId || f.data.slug === slugOrId || f.data.id === slugOrId) || null;
}

export function listEditorialRecords(kind, filters = {}, opts = {}) {
  const ctx = resolveStoreContext(kind, opts);
  let items = listJsonFiles(ctx.dir).map((f) => decorateRecord(kind, f.data, f.fullPath));

  if (filters.verdict) {
    const needle = String(filters.verdict).toLowerCase();
    items = items.filter((i) => String(i.verdictStamp || i.verdictBadge || '').toLowerCase().includes(needle));
  }
  if (filters.category) {
    const needle = String(filters.category).toLowerCase();
    items = items.filter((i) =>
      `${i.kicker || ''} ${i.topicTag || ''} ${i.verdictStamp || ''} ${i.verdictBadge || ''}`
        .toLowerCase()
        .includes(needle)
    );
  }
  if (filters.since) items = items.filter((i) => i.date && i.date >= String(filters.since));
  if (filters.until) items = items.filter((i) => i.date && i.date <= String(filters.until));
  if (filters.minScore !== undefined) {
    items = items.filter((i) => Number(i.xHeatScore ?? i.xSentimentScore ?? 0) >= Number(filters.minScore));
  }
  if (filters.maxScore !== undefined) {
    items = items.filter((i) => Number(i.xHeatScore ?? i.xSentimentScore ?? 0) <= Number(filters.maxScore));
  }
  if (filters.query) {
    const needle = String(filters.query).toLowerCase();
    items = items.filter((i) =>
      `${i.slug} ${i.title} ${i.caption || ''} ${i.roastBody || ''} ${i.summaryMd || ''}`
        .toLowerCase()
        .includes(needle)
    );
  }

  const sort = String(filters.sort || 'date').toLowerCase();
  const dir = String(filters.order || 'desc').toLowerCase() === 'asc' ? 1 : -1;
  items.sort((a, b) => {
    if (sort === 'score') {
      const sa = Number(a.xHeatScore ?? a.xSentimentScore ?? 0);
      const sb = Number(b.xHeatScore ?? b.xSentimentScore ?? 0);
      return sa !== sb ? (sa - sb) * dir : a.slug.localeCompare(b.slug);
    }
    if (sort === 'title') return String(a.title).localeCompare(String(b.title)) * dir;
    if (sort === 'slug') return a.slug.localeCompare(b.slug) * dir;
    const da = String(a.publishedAt || a.createdAt || '');
    const db = String(b.publishedAt || b.createdAt || '');
    return da !== db ? da.localeCompare(db) * dir : a.slug.localeCompare(b.slug);
  });

  const total = items.length;
  const offset = filters.offset && Number(filters.offset) > 0 ? Number(filters.offset) : 0;
  const limit = filters.limit && Number(filters.limit) > 0 ? Number(filters.limit) : null;
  const sliced = limit ? items.slice(offset, offset + limit) : items.slice(offset);
  return { total, items: sliced };
}

export function getEditorialRecord(kind, slugOrId, opts = {}) {
  const ctx = resolveStoreContext(kind, opts);
  const entry = findEntry(slugOrId, ctx.dir);
  if (!entry) return null;
  const inboundRefs = findInboundReferences(kind, entry.data.slug || entry.slug, opts);
  return {
    ...decorateRecord(kind, entry.data, entry.fullPath),
    inboundRefs,
  };
}

export function createEditorialRecord(
  kind,
  payload,
  {
    dryRun = false,
    force = false,
    convertMarkers = false,
    captionSync = true,
    opts = {},
  } = {}
) {
  const ctx = resolveStoreContext(kind, opts);
  const slug = String(payload.slug || '').trim();
  if (!slug) throw new Error(`'slug' is required to create a ${kind}.`);

  const filePath = path.join(ctx.dir, `${slug}.json`);
  if (fs.existsSync(filePath) && !force) {
    throw new Error(`${kind} '${slug}' already exists at ${path.relative(ROOT, filePath)} (use 'update' or --force).`);
  }

  let record;
  let warnings = [];
  if (kind === 'roast') {
    record = {
      id: String(payload.id || `roast_${slug.replace(/-/g, '_')}`),
      slug,
      title: String(payload.title || '').trim(),
      kicker: String(payload.kicker || '').trim(),
      roastBody: String(payload.roastBody || '').trim(),
      verdictStamp: String(payload.verdictStamp || '').trim(),
      xHeatScore: Number(payload.xHeatScore ?? 85),
      caption: String(payload.caption || '').trim(),
      cartoonPrompt: normalizeCartoonPrompt(payload.cartoonPrompt),
      mediaR2Key: String(payload.mediaR2Key || `cartoons/${slug}.jpg`),
      mediaType: String(payload.mediaType || 'image/jpeg'),
      sourceXUrls: Array.isArray(payload.sourceXUrls) ? payload.sourceXUrls : [],
      status: String(payload.status || 'published'),
      publishedAt: String(payload.publishedAt || new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')),
    };
    warnings = validateRoast(record, { imagesDir: ctx.imagesDir });
  } else {
    let summaryMd = String(payload.summaryMd || '');
    if (convertMarkers) summaryMd = convertManuscriptMarkersToBriefMd(summaryMd);
    const sources = Array.isArray(payload.telemetry?.sources)
      ? payload.telemetry.sources
      : Array.isArray(payload.sources)
        ? payload.sources
        : [];
    const createdAt = String(payload.createdAt || new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));
    record = {
      id: String(payload.id || `brief_${slug.replace(/-/g, '_')}`),
      slug,
      query: String(payload.query || payload.title || '').trim(),
      topicTag: String(payload.topicTag || '').trim(),
      verdictBadge: String(payload.verdictBadge || '').trim(),
      summaryMd,
      xSentimentScore: Number(payload.xSentimentScore ?? 50),
      keyRisks: Array.isArray(payload.keyRisks) ? payload.keyRisks : [],
      telemetry: payload.telemetry
        ? { ...payload.telemetry, sources }
        : { seeded: true, provider: 'blocking-editorial', fetchedAt: createdAt, sources },
      isPublic: payload.isPublic !== false,
      authorUserId: String(payload.authorUserId || 'max-block'),
      createdAt,
    };
    warnings = validateBrief(record, { glossaryIds: loadGlossaryIds(ctx.glossaryPath) });
  }

  if (!dryRun) {
    fs.mkdirSync(ctx.dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(record, null, 2) + '\n', 'utf8');
  }

  let captionResult = { updated: false };
  if (kind === 'roast' && captionSync) {
    captionResult = syncRoastCaptionFallback(slug, record.caption, { captionPath: ctx.captionPath, dryRun });
  }

  return {
    action: 'create',
    kind,
    slug,
    dryRun,
    filePath,
    captionUpdated: captionResult.updated,
    warnings,
    record: decorateRecord(kind, record, filePath),
  };
}

export function updateEditorialRecord(
  kind,
  slugOrId,
  patch,
  {
    dryRun = false,
    convertMarkers = false,
    captionSync = true,
    opts = {},
  } = {}
) {
  const ctx = resolveStoreContext(kind, opts);
  const entry = findEntry(slugOrId, ctx.dir);
  if (!entry) {
    throw new Error(`${kind} '${slugOrId}' not found in ${path.relative(ROOT, ctx.dir)}.`);
  }
  const existing = entry.data;
  if (patch.slug && patch.slug !== existing.slug) {
    throw new Error(`Cannot mutate slug via update ('${existing.slug}' -> '${patch.slug}'). Delete and recreate instead.`);
  }

  const next = { ...existing };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'slug' || v === undefined) continue;
    if (k === 'sources' && kind === 'brief') {
      next.telemetry = { ...(next.telemetry || {}), sources: v };
    } else if (k === 'telemetry' && kind === 'brief' && v && typeof v === 'object') {
      next.telemetry = { ...(next.telemetry || {}), ...v };
    } else if (k === 'xHeatScore' || k === 'xSentimentScore') {
      next[k] = Number(v);
    } else if (k === 'cartoonPrompt') {
      next[k] = normalizeCartoonPrompt(v);
    } else {
      next[k] = v;
    }
  }
  if (kind === 'brief' && convertMarkers && typeof next.summaryMd === 'string') {
    next.summaryMd = convertManuscriptMarkersToBriefMd(next.summaryMd);
  }

  const warnings =
    kind === 'roast'
      ? validateRoast(next, { imagesDir: ctx.imagesDir })
      : validateBrief(next, { glossaryIds: loadGlossaryIds(ctx.glossaryPath) });

  if (!dryRun) {
    fs.writeFileSync(entry.fullPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
  }

  let captionResult = { updated: false };
  if (kind === 'roast' && captionSync && patch.caption !== undefined) {
    captionResult = syncRoastCaptionFallback(next.slug, next.caption, { captionPath: ctx.captionPath, dryRun });
  }

  return {
    action: 'update',
    kind,
    slug: next.slug,
    dryRun,
    filePath: entry.fullPath,
    captionUpdated: captionResult.updated,
    warnings,
    record: decorateRecord(kind, next, entry.fullPath),
  };
}

export function deleteEditorialRecord(
  kind,
  slugOrId,
  {
    dryRun = false,
    force = false,
    captionSync = true,
    withMedia = false,
    opts = {},
  } = {}
) {
  const ctx = resolveStoreContext(kind, opts);
  const entry = findEntry(slugOrId, ctx.dir);
  if (!entry) {
    throw new Error(`${kind} '${slugOrId}' not found in ${path.relative(ROOT, ctx.dir)}.`);
  }
  const target = entry.data;
  const inboundRefs = findInboundReferences(kind, target.slug, opts);
  if (inboundRefs.articleRefs.length > 0 && !force) {
    const refs = inboundRefs.articleRefs.map((r) => `[${r.type}] ${r.slug} (${r.path})`).join(', ');
    throw new Error(
      `Refusing to delete ${kind} '${target.slug}' — still referenced by ${inboundRefs.articleRefs.length} item(s): ${refs}. Pass --force to override.`
    );
  }

  if (!dryRun) {
    fs.unlinkSync(entry.fullPath);
  }

  let captionRemoved = false;
  if (kind === 'roast' && captionSync) {
    captionRemoved = removeRoastCaptionFallback(target.slug, { captionPath: ctx.captionPath, dryRun }).removed;
  }

  const removedFiles = [];
  if (kind === 'roast' && withMedia && target.mediaR2Key) {
    const imgFile = path.join(ctx.imagesDir, target.mediaR2Key);
    if (fs.existsSync(imgFile)) {
      if (!dryRun) fs.unlinkSync(imgFile);
      removedFiles.push(imgFile);
    }
  }

  return {
    action: 'delete',
    kind,
    slug: target.slug,
    dryRun,
    filePath: entry.fullPath,
    captionRemoved,
    removedFiles,
    inboundRefs,
  };
}
