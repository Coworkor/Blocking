/**
 * Pure domain CRUD store for D1-backed release bundle collections (`roast` and `brief`).
 * Supports shard synchronization, `roast-caption.ts` fallback syncing, optional
 * cartoon/prompt cleanup, plain-JSX leak validation, and inbound delete guards.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  BRIEF_VERDICTS,
  DATA_DIR,
  GLOSSARY_PATH,
  LIMITS,
  RELEASES_DIR,
  ROAST_STAMPS,
  ROOT,
} from '../lib/config.mjs';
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

function resolveBundleContext(opts = {}) {
  const dataDir = opts.dataDir ?? DATA_DIR;
  const releasesDir = opts.releasesDir ?? RELEASES_DIR;
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;
  const captionPath = opts.captionPath ?? DEFAULT_ROAST_CAPTION_PATH;
  const imagesDir = opts.imagesDir ?? path.join(ROOT, 'public/images');

  let editorialPath = null;
  if (opts.file) {
    editorialPath = path.resolve(opts.file);
  } else if (opts.date) {
    editorialPath = path.join(dataDir, `editorial-${opts.date}.json`);
  } else if (fs.existsSync(dataDir)) {
    const latest = fs
      .readdirSync(dataDir)
      .filter((f) => /^editorial-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .reverse()[0];
    if (latest) editorialPath = path.join(dataDir, latest);
  }
  if (!editorialPath || !fs.existsSync(editorialPath)) {
    throw new Error(`Editorial release bundle not found: ${editorialPath || '(none)'}`);
  }
  const bundle = JSON.parse(fs.readFileSync(editorialPath, 'utf8'));
  const releaseDate = String(
    bundle.releaseDate || path.basename(editorialPath).match(/(\d{4}-\d{2}-\d{2})/)?.[1] || ''
  );
  bundle.roastSignals = Array.isArray(bundle.roastSignals) ? bundle.roastSignals : [];
  bundle.researchBriefs = Array.isArray(bundle.researchBriefs) ? bundle.researchBriefs : [];
  return { bundle, editorialPath, releaseDate, dataDir, releasesDir, glossaryPath, captionPath, imagesDir };
}

function saveBundle(editorialPath, bundle, dryRun) {
  bundle.roastSignals.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  bundle.researchBriefs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  if (!dryRun) {
    fs.writeFileSync(editorialPath, JSON.stringify(bundle, null, 2) + '\n', 'utf8');
  }
}

function loadGlossaryIds(glossaryPath) {
  if (!glossaryPath || !fs.existsSync(glossaryPath)) return new Set();
  const terms = JSON.parse(fs.readFileSync(glossaryPath, 'utf8'));
  return new Set(terms.map((t) => String(t.id)));
}

function collectionKey(kind) {
  return kind === 'roast' ? 'roastSignals' : 'researchBriefs';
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

function syncRecordToShard({ releasesDir, releaseDate, shardName, kind, action, record, dryRun }) {
  const key = collectionKey(kind);
  const releaseDir = path.join(releasesDir, releaseDate);
  const updatedShards = [];
  if (!releaseDate || !fs.existsSync(releaseDir)) return updatedShards;

  if (action === 'create' && shardName) {
    const safeName = shardName.endsWith('.json') ? shardName : `${shardName}.json`;
    const shardPath = path.join(releaseDir, safeName);
    const shard = fs.existsSync(shardPath)
      ? JSON.parse(fs.readFileSync(shardPath, 'utf8'))
      : { releaseDate, roastSignals: [], researchBriefs: [], glossaryAdditions: [] };
    const list = Array.isArray(shard[key]) ? shard[key] : [];
    const idx = list.findIndex((item) => item.slug === record.slug);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    shard[key] = list;
    if (!dryRun) fs.writeFileSync(shardPath, JSON.stringify(shard, null, 2) + '\n', 'utf8');
    updatedShards.push(shardPath);
    return updatedShards;
  }

  const shardFiles = fs.readdirSync(releaseDir).filter((f) => /^direction-.+\.json$/.test(f)).sort();
  for (const sf of shardFiles) {
    const shardPath = path.join(releaseDir, sf);
    const shard = JSON.parse(fs.readFileSync(shardPath, 'utf8'));
    const list = Array.isArray(shard[key]) ? shard[key] : [];
    const idx = list.findIndex((item) => item.slug === record.slug);
    if (idx === -1) continue;
    if (action === 'update') list[idx] = record;
    else if (action === 'delete') list.splice(idx, 1);
    shard[key] = list;
    if (!dryRun) fs.writeFileSync(shardPath, JSON.stringify(shard, null, 2) + '\n', 'utf8');
    updatedShards.push(shardPath);
  }
  return updatedShards;
}

function decorateRecord(kind, record) {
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
  };
  return { ...base, ...formatEntryLinks(base) };
}

export function listEditorialRecords(kind, filters = {}, opts = {}) {
  const { bundle, editorialPath, releaseDate } = resolveBundleContext(opts);
  const key = collectionKey(kind);
  let items = bundle[key].map((r) => decorateRecord(kind, r));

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
  return { releaseDate, editorialPath, total, items: sliced };
}

export function getEditorialRecord(kind, slugOrId, opts = {}) {
  const { bundle, editorialPath, releaseDate } = resolveBundleContext(opts);
  const key = collectionKey(kind);
  const found = bundle[key].find((r) => r.slug === slugOrId || r.id === slugOrId);
  if (!found) return null;
  const inboundRefs = findInboundReferences(kind, found.slug, opts);
  return {
    ...decorateRecord(kind, found),
    releaseDate,
    editorialPath,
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
    shard = null,
    opts = {},
  } = {}
) {
  const ctx = resolveBundleContext(opts);
  const key = collectionKey(kind);
  const slug = String(payload.slug || '').trim();
  if (!slug) throw new Error(`'slug' is required to create a ${kind}.`);

  const existingIdx = ctx.bundle[key].findIndex((r) => r.slug === slug);
  if (existingIdx >= 0 && !force) {
    throw new Error(`${kind} '${slug}' already exists in ${path.basename(ctx.editorialPath)} (use 'update' or --force).`);
  }

  let record;
  let warnings = [];
  if (kind === 'roast') {
    const promptPath = path.join(ctx.releasesDir, ctx.releaseDate, 'prompts', `${slug}.json`);
    const defaultPrompt = fs.existsSync(promptPath) ? fs.readFileSync(promptPath, 'utf8').trim() : '';
    const rawPrompt = payload.cartoonPrompt ?? defaultPrompt;
    record = {
      id: String(payload.id || `roast_${slug.replace(/-/g, '_')}`),
      slug,
      title: String(payload.title || '').trim(),
      kicker: String(payload.kicker || '').trim(),
      roastBody: String(payload.roastBody || '').trim(),
      verdictStamp: String(payload.verdictStamp || '').trim(),
      xHeatScore: Number(payload.xHeatScore ?? 85),
      caption: String(payload.caption || '').trim(),
      cartoonPrompt: typeof rawPrompt === 'string' ? rawPrompt : JSON.stringify(rawPrompt),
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

  if (existingIdx >= 0) ctx.bundle[key][existingIdx] = record;
  else ctx.bundle[key].push(record);

  saveBundle(ctx.editorialPath, ctx.bundle, dryRun);

  let captionResult = { updated: false };
  if (kind === 'roast' && captionSync) {
    captionResult = syncRoastCaptionFallback(slug, record.caption, { captionPath: ctx.captionPath, dryRun });
  }
  const updatedShards = shard
    ? syncRecordToShard({
        releasesDir: ctx.releasesDir,
        releaseDate: ctx.releaseDate,
        shardName: shard,
        kind,
        action: 'create',
        record,
        dryRun,
      })
    : [];

  return {
    action: 'create',
    kind,
    slug,
    dryRun,
    editorialPath: ctx.editorialPath,
    captionUpdated: captionResult.updated,
    updatedShards,
    warnings,
    record: decorateRecord(kind, record),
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
    syncShards = false,
    opts = {},
  } = {}
) {
  const ctx = resolveBundleContext(opts);
  const key = collectionKey(kind);
  const idx = ctx.bundle[key].findIndex((r) => r.slug === slugOrId || r.id === slugOrId);
  if (idx === -1) {
    throw new Error(`${kind} '${slugOrId}' not found in ${path.basename(ctx.editorialPath)}.`);
  }
  const existing = ctx.bundle[key][idx];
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
    } else if (k === 'cartoonPrompt' && typeof v !== 'string') {
      next[k] = JSON.stringify(v);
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

  ctx.bundle[key][idx] = next;
  saveBundle(ctx.editorialPath, ctx.bundle, dryRun);

  let captionResult = { updated: false };
  if (kind === 'roast' && captionSync && patch.caption !== undefined) {
    captionResult = syncRoastCaptionFallback(next.slug, next.caption, { captionPath: ctx.captionPath, dryRun });
  }
  const updatedShards = syncShards
    ? syncRecordToShard({
        releasesDir: ctx.releasesDir,
        releaseDate: ctx.releaseDate,
        kind,
        action: 'update',
        record: next,
        dryRun,
      })
    : [];

  return {
    action: 'update',
    kind,
    slug: next.slug,
    dryRun,
    editorialPath: ctx.editorialPath,
    captionUpdated: captionResult.updated,
    updatedShards,
    warnings,
    record: decorateRecord(kind, next),
  };
}

export function deleteEditorialRecord(
  kind,
  slugOrId,
  {
    dryRun = false,
    force = false,
    captionSync = true,
    syncShards = false,
    withMedia = false,
    opts = {},
  } = {}
) {
  const ctx = resolveBundleContext(opts);
  const key = collectionKey(kind);
  const idx = ctx.bundle[key].findIndex((r) => r.slug === slugOrId || r.id === slugOrId);
  if (idx === -1) {
    throw new Error(`${kind} '${slugOrId}' not found in ${path.basename(ctx.editorialPath)}.`);
  }
  const target = ctx.bundle[key][idx];
  const inboundRefs = findInboundReferences(kind, target.slug, opts);
  if (inboundRefs.articleRefs.length > 0 && !force) {
    const refs = inboundRefs.articleRefs.map((r) => `[${r.type}] ${r.slug} (${r.path})`).join(', ');
    throw new Error(
      `Refusing to delete ${kind} '${target.slug}' — still referenced by ${inboundRefs.articleRefs.length} item(s): ${refs}. Pass --force to override.`
    );
  }

  ctx.bundle[key].splice(idx, 1);
  saveBundle(ctx.editorialPath, ctx.bundle, dryRun);

  let captionRemoved = false;
  if (kind === 'roast' && captionSync) {
    captionRemoved = removeRoastCaptionFallback(target.slug, { captionPath: ctx.captionPath, dryRun }).removed;
  }
  const updatedShards = syncShards
    ? syncRecordToShard({
        releasesDir: ctx.releasesDir,
        releaseDate: ctx.releaseDate,
        kind,
        action: 'delete',
        record: target,
        dryRun,
      })
    : [];

  const removedFiles = [];
  if (kind === 'roast' && withMedia) {
    if (target.mediaR2Key) {
      const imgFile = path.join(ctx.imagesDir, target.mediaR2Key);
      if (fs.existsSync(imgFile)) {
        if (!dryRun) fs.unlinkSync(imgFile);
        removedFiles.push(imgFile);
      }
    }
    const promptFile = path.join(ctx.releasesDir, ctx.releaseDate, 'prompts', `${target.slug}.json`);
    if (fs.existsSync(promptFile)) {
      if (!dryRun) fs.unlinkSync(promptFile);
      removedFiles.push(promptFile);
    }
  }

  return {
    action: 'delete',
    kind,
    slug: target.slug,
    dryRun,
    editorialPath: ctx.editorialPath,
    captionRemoved,
    updatedShards,
    removedFiles,
    inboundRefs,
  };
}
