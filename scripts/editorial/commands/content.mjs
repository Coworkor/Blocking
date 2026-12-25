/**
 * Unified CRUD CLI command router for all 5 BLOCKING content collections:
 *   report | learn | roast | brief | glossary
 *
 * Actions: list | get | create | update | delete
 * Supports `--input`, `--patch-file`, `--stdin`, inline flags, `--dry-run`, `--json`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/config.mjs';
import {
  createMdxRecord,
  deleteMdxRecord,
  getMdxRecord,
  listMdxRecords,
  updateMdxRecord,
} from '../stores/mdx-store.mjs';
import {
  createEditorialRecord,
  deleteEditorialRecord,
  getEditorialRecord,
  listEditorialRecords,
  updateEditorialRecord,
} from '../stores/editorial-store.mjs';
import {
  createGlossaryRecord,
  deleteGlossaryRecord,
  getGlossaryRecord,
  listGlossaryRecords,
  updateGlossaryRecord,
} from '../stores/glossary-store.mjs';

const RESOURCE_ALIASES = {
  report: 'report',
  reports: 'report',
  learn: 'learn',
  guide: 'learn',
  guides: 'learn',
  roast: 'roast',
  roasts: 'roast',
  signal: 'roast',
  signals: 'roast',
  brief: 'brief',
  briefs: 'brief',
  glossary: 'glossary',
  term: 'glossary',
  terms: 'glossary',
};

const ACTION_ALIASES = {
  list: 'list',
  ls: 'list',
  get: 'get',
  show: 'get',
  read: 'get',
  create: 'create',
  add: 'create',
  new: 'create',
  update: 'update',
  edit: 'update',
  patch: 'update',
  set: 'update',
  delete: 'delete',
  rm: 'delete',
  remove: 'delete',
};

export function normalizeResource(raw) {
  return RESOURCE_ALIASES[String(raw || '').toLowerCase()] || null;
}

export function normalizeAction(raw) {
  return ACTION_ALIASES[String(raw || '').toLowerCase()] || null;
}

function printHelp() {
  console.log(`BLOCKING Content CRUD CLI (all 5 collections)

Usage:
  pnpm run editorial:content -- <resource> <action> [slug-or-id] [flags]
  node scripts/editorial-cli.mjs <report|learn|roast|brief|glossary> <action> [slug-or-id] [flags]

Resources: report | learn | roast | brief | glossary  (aliases: reports, guide, signal, term...)
Actions:   list (ls) | get (show) | create (add) | update (edit/patch) | delete (rm)

Global Flags:
  --json                 Machine-readable JSON output
  --dry-run              Validate & preview changes without writing files
  --force                Override conflict / inbound-reference guards
  --date <YYYY-MM-DD>    Target specific editorial-YYYY-MM-DD.json (roast/brief)
  --file <path>          Target explicit release bundle file (roast/brief)
  --help, -h             Show this help

Input Flags (create / update):
  --input <file.json> | --patch-file <file.json> | --stdin
  --body-file <file.md> | --summary-file <file.md> | --prompt-file <file.json>
  --convert-markers      Convert [[term-id|surface]] -> <Term> (MDX) or [surface](/glossary/#id) (Brief)
  --no-catalog-sync      Skip updating src/data/catalog.ts (report/learn)
  --no-caption-sync      Skip updating src/lib/roast-caption.ts (roast)
  --sync-shards          Sync roast/brief updates/deletes to releases/<date>/direction-*.json
  --shard <name.json>    Also write newly created roast/brief into releases/<date>/<name.json>
  --bidirectional        Also append reciprocal related[] links (glossary create)
  --add-related a,b      Append glossary related[] IDs (glossary update)
  --remove-related a,b   Remove glossary related[] IDs (glossary update)

Delete Flags:
  --reindex              Compact remaining Learn stepOrder values 1..N (learn delete)
  --clean-related        Strip deleted term ID from other terms' related[] (glossary delete)
  --with-media           Also remove local cartoon image & prompt JSON (roast delete)

List / Filter Flags:
  --query <substr>  --category <substr>  --track <beginner|builder|skeptic>
  --verdict <substr>  --since <YYYY-MM-DD>  --until <YYYY-MM-DD>
  --min-score <n>  --max-score <n>  --orphan (glossary)
  --sort <date|title|slug|score|step|citations|category|id>  --order <asc|desc>
  --offset <n>  --limit <n>  --with-body (get report/learn)

Examples:
  pnpm run editorial:content -- report list --sort date --limit 5
  pnpm run editorial:content -- learn get auditing-depin-host-security-and-governance-kill-switches --with-body
  pnpm run editorial:content -- roast list --verdict "SHIPPING CODE"
  pnpm run editorial:content -- brief create --input brief.json --convert-markers --dry-run
  pnpm run editorial:content -- glossary create --id my-term --term "My Term" --category "AI Agents" \\
    --plain-english "..." --cynics-translation "..." --related autonomous-agent --bidirectional --dry-run
  pnpm run editorial:content -- glossary delete orphan-term --clean-related --dry-run`);
}

function splitCsv(val) {
  if (Array.isArray(val)) return val.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof val !== 'string') return [];
  return val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseJsonOrPipeArray(val) {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (trimmed.startsWith('[')) return JSON.parse(trimmed);
  return trimmed
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseJsonFlag(val, flagName) {
  if (typeof val !== 'string') return val;
  try {
    return JSON.parse(val);
  } catch (err) {
    throw new Error(`Invalid JSON for --${flagName}: ${err.message}`);
  }
}

function readInputPayload(flags) {
  let payload = {};
  const inputFile =
    typeof flags.input === 'string'
      ? flags.input
      : typeof flags['patch-file'] === 'string'
        ? flags['patch-file']
        : null;
  if (inputFile) {
    const abs = path.resolve(ROOT, inputFile);
    if (!fs.existsSync(abs)) throw new Error(`Input JSON file not found: ${abs}`);
    payload = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } else if (flags.stdin) {
    const raw = fs.readFileSync(0, 'utf8').trim();
    if (!raw) throw new Error('--stdin specified but stdin was empty.');
    payload = JSON.parse(raw);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Input payload must be a JSON object.');
  }
  return { ...payload };
}

function applyInlineFlags(resource, base, flags, positionalSlug) {
  const out = { ...base };
  if (positionalSlug && resource === 'glossary' && !out.id) out.id = positionalSlug;
  else if (positionalSlug && resource !== 'glossary' && !out.slug) out.slug = positionalSlug;

  const strMap = [
    ['slug', 'slug'],
    ['id', 'id'],
    ['title', 'title'],
    ['subtitle', 'subtitle'],
    ['category', 'category'],
    ['reading-time', 'readingTime'],
    ['published-at', 'publishedAt'],
    ['created-at', 'createdAt'],
    ['track', 'track'],
    ['summary', 'summary'],
    ['duration', 'duration'],
    ['body', 'body'],
    ['kicker', 'kicker'],
    ['caption', 'caption'],
    ['roast-body', 'roastBody'],
    ['media-r2-key', 'mediaR2Key'],
    ['status', 'status'],
    ['query', 'query'],
    ['topic-tag', 'topicTag'],
    ['summary-md', 'summaryMd'],
    ['term', 'term'],
    ['plain-english', 'plain_english'],
    ['cynics-translation', 'cynics_translation'],
  ];
  for (const [flag, key] of strMap) {
    if (typeof flags[flag] === 'string') out[key] = flags[flag];
  }

  if (typeof flags.verdict === 'string') {
    if (resource === 'roast') out.verdictStamp = flags.verdict;
    else if (resource === 'brief') out.verdictBadge = flags.verdict;
  }
  if (flags.step !== undefined) out.stepOrder = Number(flags.step);
  if (flags.heat !== undefined) out.xHeatScore = Number(flags.heat);
  if (flags.sentiment !== undefined) out.xSentimentScore = Number(flags.sentiment);
  if (flags['key-takeaways'] !== undefined) out.keyTakeaways = parseJsonOrPipeArray(flags['key-takeaways']);
  if (flags['key-risks'] !== undefined) out.keyRisks = parseJsonOrPipeArray(flags['key-risks']);
  if (flags.sources !== undefined) out.sources = parseJsonOrPipeArray(flags.sources);
  if (flags.metrics !== undefined) out.metrics = parseJsonFlag(flags.metrics, 'metrics');
  if (flags.related !== undefined) out.related = splitCsv(flags.related);
  if (typeof flags['cartoon-prompt'] === 'string') out.cartoonPrompt = flags['cartoon-prompt'];

  if (typeof flags['body-file'] === 'string') {
    const abs = path.resolve(ROOT, flags['body-file']);
    if (!fs.existsSync(abs)) throw new Error(`Body file not found: ${abs}`);
    const content = fs.readFileSync(abs, 'utf8');
    if (resource === 'roast') out.roastBody = content.trim();
    else if (resource === 'brief') out.summaryMd = content;
    else out.body = content;
  }
  if (typeof flags['summary-file'] === 'string') {
    const abs = path.resolve(ROOT, flags['summary-file']);
    if (!fs.existsSync(abs)) throw new Error(`Summary file not found: ${abs}`);
    out.summaryMd = fs.readFileSync(abs, 'utf8');
  }
  if (typeof flags['prompt-file'] === 'string') {
    const abs = path.resolve(ROOT, flags['prompt-file']);
    if (!fs.existsSync(abs)) throw new Error(`Prompt file not found: ${abs}`);
    out.cartoonPrompt = fs.readFileSync(abs, 'utf8').trim();
  }
  return out;
}

function buildFilters(flags) {
  return {
    query: typeof flags.query === 'string' ? flags.query : undefined,
    category: typeof flags.category === 'string' ? flags.category : undefined,
    track: typeof flags.track === 'string' ? flags.track : undefined,
    verdict: typeof flags.verdict === 'string' ? flags.verdict : undefined,
    since: typeof flags.since === 'string' ? flags.since : undefined,
    until: typeof flags.until === 'string' ? flags.until : undefined,
    minScore: flags['min-score'] !== undefined ? Number(flags['min-score']) : undefined,
    maxScore: flags['max-score'] !== undefined ? Number(flags['max-score']) : undefined,
    orphan: Boolean(flags.orphan),
    sort: typeof flags.sort === 'string' ? flags.sort : undefined,
    order: typeof flags.order === 'string' ? flags.order : undefined,
    offset: flags.offset !== undefined ? Number(flags.offset) : undefined,
    limit: flags.limit !== undefined ? Number(flags.limit) : undefined,
  };
}

function printListResult(resource, res) {
  const headerExtra = res.releaseDate ? ` (release: ${res.releaseDate})` : '';
  console.log(`=== ${resource.toUpperCase()} (${res.items.length} of ${res.total})${headerExtra} ===`);
  if (!res.items.length) {
    console.log('  (no matching entries)');
    return;
  }
  for (const item of res.items) {
    if (resource === 'report') {
      console.log(`  ${item.date || '—'} | ${item.slug} | ${item.category} | ${item.title} (${item.path})`);
    } else if (resource === 'learn') {
      console.log(`  ${item.track} #${item.stepOrder} | ${item.date || '—'} | ${item.slug} | ${item.title} (${item.path})`);
    } else if (resource === 'roast') {
      console.log(`  ${item.date || '—'} | heat=${item.xHeatScore} | ${item.verdictStamp} | ${item.slug} | ${item.title}`);
    } else if (resource === 'brief') {
      console.log(`  ${item.date || '—'} | sent=${item.xSentimentScore} | ${item.verdictBadge} | ${item.slug} | ${item.title}`);
    } else {
      console.log(`  ${item.id} | ${item.category} | cites=${item.citedByCount} | ${item.term} (${item.path})`);
    }
  }
}

function printGetResult(resource, item) {
  console.log(`=== [${resource.toUpperCase()}] ${item.title} ===`);
  console.log(`ID / Slug: ${item.id} / ${item.slug}`);
  if (item.date) console.log(`Date:      ${item.publishedAt || item.createdAt || item.date}`);
  if (item.category) console.log(`Category:  ${item.category}`);
  if (item.track) console.log(`Track:     ${item.track} · Step ${item.stepOrder}`);
  if (item.verdictStamp || item.verdictBadge) console.log(`Verdict:   ${item.verdictStamp || item.verdictBadge}`);
  if (item.xHeatScore !== undefined) console.log(`Heat:      ${item.xHeatScore}`);
  if (item.xSentimentScore !== undefined) console.log(`Sentiment: ${item.xSentimentScore}`);
  console.log(`Path:      ${item.path}`);
  console.log(`URL:       ${item.url}`);
  console.log(`Markdown:  ${item.markdownLink}`);
  if (resource === 'glossary') {
    console.log(`Manuscript: ${item.manuscriptTag}`);
    console.log(`MDX:        ${item.mdxTag}`);
    console.log(`Brief MD:   ${item.briefLink}`);
    console.log(`\nPlain English: ${item.plain_english}`);
    console.log(`Cynic's Translation: ${item.cynics_translation}`);
    console.log(`Related (${item.related.length}): ${item.related.join(', ') || 'none'}`);
    console.log(`Cited By (${item.citedBy.length}): ${item.citedBy.map((c) => `[${c.type}] ${c.slug}`).join(', ') || '0 (orphan)'}`);
    if (item.referencedByRelated?.length) {
      console.log(`In peer related[] (${item.referencedByRelated.length}): ${item.referencedByRelated.map((r) => r.id).join(', ')}`);
    }
  } else {
    if (item.caption) console.log(`Caption:   ${item.caption}`);
    if (item.headings?.length) console.log(`\nHeadings (${item.headings.length}):\n  - ${item.headings.join('\n  - ')}`);
    if (item.termIds?.length) console.log(`\nTerms (${item.termIds.length}): ${item.termIds.join(', ')}`);
    if (item.inboundRefs?.articleRefs?.length) {
      console.log(
        `\nInbound Refs (${item.inboundRefs.articleRefs.length}): ${item.inboundRefs.articleRefs.map((r) => `[${r.type}] ${r.slug}`).join(', ')}`
      );
    }
    if (item.body) console.log(`\n--- BODY ---\n${item.body}`);
  }
}

function printMutationResult(res) {
  const prefix = res.dryRun ? '[DRY-RUN] ' : '';
  const target = res.slug || res.id;
  console.log(`${prefix}${res.action.toUpperCase()} ${res.kind} '${target}' OK.`);
  if (res.filePath) console.log(`  File: ${path.relative(ROOT, res.filePath)}`);
  if (res.editorialPath) console.log(`  Bundle: ${path.relative(ROOT, res.editorialPath)}`);
  if (res.glossaryPath) console.log(`  Glossary: ${path.relative(ROOT, res.glossaryPath)}`);
  if (res.catalogUpdated) console.log(`  Catalog: src/data/catalog.ts ${res.dryRun ? 'would update' : 'updated'}`);
  if (res.captionUpdated) console.log(`  Caption fallback: src/lib/roast-caption.ts ${res.dryRun ? 'would update' : 'updated'}`);
  if (res.captionRemoved) console.log(`  Caption fallback: src/lib/roast-caption.ts ${res.dryRun ? 'would remove entry' : 'removed entry'}`);
  if (res.updatedShards?.length) {
    console.log(`  Shards: ${res.updatedShards.map((p) => path.relative(ROOT, p)).join(', ')}`);
  }
  if (res.reindexed?.length) {
    console.log(`  Reindexed steps: ${res.reindexed.map((r) => `${r.slug} (${r.from}->${r.to})`).join(', ')}`);
  }
  if (res.reciprocatedIn?.length) {
    console.log(`  Reciprocated related[] in: ${res.reciprocatedIn.join(', ')}`);
  }
  if (res.cleanedRelatedIn?.length) {
    console.log(`  Cleaned related[] in: ${res.cleanedRelatedIn.join(', ')}`);
  }
  if (res.removedFiles?.length) {
    console.log(`  Removed files: ${res.removedFiles.map((p) => path.relative(ROOT, p)).join(', ')}`);
  }
  for (const w of res.warnings || []) {
    console.warn(`  WARN: ${w}`);
  }
}

function emit(payload, asJson, printer) {
  if (asJson) console.log(JSON.stringify(payload, null, 2));
  else printer(payload);
}

export function cmdContent(positionals = [], flags = {}) {
  if (flags.help || flags.h || positionals.length === 0) {
    printHelp();
    return;
  }

  const resource = normalizeResource(positionals[0]);
  if (!resource) {
    throw new Error(`Unknown content resource '${positionals[0]}'. Expected: report|learn|roast|brief|glossary`);
  }
  const action = normalizeAction(positionals[1] || 'list');
  if (!action) {
    throw new Error(`Unknown action '${positionals[1]}'. Expected: list|get|create|update|delete`);
  }
  const slugOrId = positionals[2] || (typeof flags.slug === 'string' ? flags.slug : typeof flags.id === 'string' ? flags.id : null);
  const asJson = Boolean(flags.json);
  const dryRun = Boolean(flags['dry-run']);
  const force = Boolean(flags.force);
  const storeOpts = {
    date: typeof flags.date === 'string' ? flags.date : undefined,
    file: typeof flags.file === 'string' ? flags.file : undefined,
  };

  if (action === 'list') {
    const filters = buildFilters(flags);
    let res;
    if (resource === 'report' || resource === 'learn') res = listMdxRecords(resource, filters, storeOpts);
    else if (resource === 'roast' || resource === 'brief') res = listEditorialRecords(resource, filters, storeOpts);
    else res = listGlossaryRecords(filters, storeOpts);
    emit(res, asJson, (r) => printListResult(resource, r));
    return;
  }

  if (action === 'get') {
    if (!slugOrId) throw new Error(`Slug or ID is required: content ${resource} get <slug-or-id>`);
    let item;
    if (resource === 'report' || resource === 'learn') {
      item = getMdxRecord(resource, slugOrId, { includeBody: Boolean(flags['with-body']), opts: storeOpts });
    } else if (resource === 'roast' || resource === 'brief') {
      item = getEditorialRecord(resource, slugOrId, storeOpts);
    } else {
      item = getGlossaryRecord(slugOrId, storeOpts);
    }
    if (!item) throw new Error(`${resource} '${slugOrId}' not found.`);
    emit(item, asJson, (it) => printGetResult(resource, it));
    return;
  }

  if (action === 'create') {
    const payload = applyInlineFlags(resource, readInputPayload(flags), flags, slugOrId);
    let res;
    if (resource === 'report' || resource === 'learn') {
      res = createMdxRecord(resource, payload, {
        dryRun,
        force,
        convertMarkers: Boolean(flags['convert-markers']),
        autoCatalog: !flags['no-catalog-sync'],
        opts: storeOpts,
      });
    } else if (resource === 'roast' || resource === 'brief') {
      res = createEditorialRecord(resource, payload, {
        dryRun,
        force,
        convertMarkers: Boolean(flags['convert-markers']),
        captionSync: !flags['no-caption-sync'],
        shard: typeof flags.shard === 'string' ? flags.shard : null,
        opts: storeOpts,
      });
    } else {
      res = createGlossaryRecord(payload, {
        dryRun,
        force,
        bidirectional: Boolean(flags.bidirectional),
        opts: storeOpts,
      });
    }
    emit(res, asJson, printMutationResult);
    return;
  }

  if (action === 'update') {
    if (!slugOrId) throw new Error(`Slug or ID is required: content ${resource} update <slug-or-id>`);
    const patch = applyInlineFlags(resource, readInputPayload(flags), flags, null);
    let res;
    if (resource === 'report' || resource === 'learn') {
      res = updateMdxRecord(resource, slugOrId, patch, {
        dryRun,
        force,
        replaceBody: Boolean(flags['body-file'] || flags.body !== undefined || patch.body !== undefined),
        convertMarkers: Boolean(flags['convert-markers']),
        autoCatalog: !flags['no-catalog-sync'],
        opts: storeOpts,
      });
    } else if (resource === 'roast' || resource === 'brief') {
      res = updateEditorialRecord(resource, slugOrId, patch, {
        dryRun,
        convertMarkers: Boolean(flags['convert-markers']),
        captionSync: !flags['no-caption-sync'],
        syncShards: Boolean(flags['sync-shards']),
        opts: storeOpts,
      });
    } else {
      res = updateGlossaryRecord(slugOrId, patch, {
        dryRun,
        addRelated: splitCsv(flags['add-related']),
        removeRelated: splitCsv(flags['remove-related']),
        opts: storeOpts,
      });
    }
    emit(res, asJson, printMutationResult);
    return;
  }

  if (action === 'delete') {
    if (!slugOrId) throw new Error(`Slug or ID is required: content ${resource} delete <slug-or-id>`);
    let res;
    if (resource === 'report' || resource === 'learn') {
      res = deleteMdxRecord(resource, slugOrId, {
        dryRun,
        force,
        reindex: Boolean(flags.reindex),
        autoCatalog: !flags['no-catalog-sync'],
        opts: storeOpts,
      });
    } else if (resource === 'roast' || resource === 'brief') {
      res = deleteEditorialRecord(resource, slugOrId, {
        dryRun,
        force,
        captionSync: !flags['no-caption-sync'],
        syncShards: Boolean(flags['sync-shards']),
        withMedia: Boolean(flags['with-media']),
        opts: storeOpts,
      });
    } else {
      res = deleteGlossaryRecord(slugOrId, {
        dryRun,
        force,
        cleanRelated: Boolean(flags['clean-related']),
        opts: storeOpts,
      });
    }
    emit(res, asJson, printMutationResult);
  }
}
