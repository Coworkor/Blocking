/**
 * Pure content inventory, full-text search, deduplication, and internal-link
 * graph helpers across BLOCKING's 5 editorial surfaces:
 *   - Reports (`src/content/reports/*.mdx`)       -> /reports/<slug>/
 *   - Learn Guides (`src/content/learn/*.mdx`)    -> /learn/<slug>/
 *   - Daily Roasts (`editorial-*.json`)           -> /signals/<slug>
 *   - Research Briefs (`editorial-*.json`)        -> /briefs/<slug>
 *   - Glossary Terms (`glossary/terms.json`)      -> /glossary/#<id>
 *
 * Strictly pure: no console output, no process.exit. Accepts path overrides
 * in `loadContentInventory` so tests can run against isolated temp fixtures.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  DATA_DIR,
  GLOSSARY_PATH,
  LEARN_DIR,
  RELEASES_DIR,
  REPORTS_DIR,
  TRACK_ORDER,
} from './config.mjs';
import { listMdxFiles, parseFrontmatter } from './fs-utils.mjs';
import { stripFencedCodeBlocks, stripInlineCode } from './markdown-checks.mjs';

const SITE_ORIGIN = 'https://blocking.net';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'with', 'from', 'into', 'onto',
  'over', 'under', 'about', 'that', 'this', 'these', 'those', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'to', 'of', 'in', 'on', 'at', 'by',
  'as', 'it', 'its', 'vs', 'why', 'how', 'what', 'when', 'where', 'who',
  'can', 'will', 'would', 'should', 'could', 'not', 'but', 'new', 'more',
  'than', 'then', 'their', 'our', 'your', 'just', 'only', 'also', 'out',
  'up', 'down', 'after', 'before', 'while', 'during', 'between', 'across',
]);

const GENERIC_SITE_WORDS = new Set([
  'ai', 'crypto', 'blockchain', 'web3', 'agent', 'agents',
  'token', 'tokens', 'on-chain', 'onchain', 'chain', 'chains',
  'protocol', 'protocols', 'network', 'networks', 'model', 'models',
]);

function resolveEditorialJsonInDir(dataDir, dateFlag) {
  if (!dataDir || !fs.existsSync(dataDir)) return null;
  if (typeof dateFlag === 'string' && dateFlag.trim()) {
    const exact = path.join(dataDir, `editorial-${dateFlag.trim()}.json`);
    if (!fs.existsSync(exact)) {
      throw new Error(`Editorial release bundle not found: ${exact}`);
    }
    return exact;
  }
  const candidates = fs
    .readdirSync(dataDir)
    .filter((f) => /^editorial-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .reverse();
  return candidates.length ? path.join(dataDir, candidates[0]) : null;
}

function loadFactLedgerInDir(releasesDir, releaseDate) {
  if (!releasesDir || !releaseDate) return null;
  const ledgerPath = path.join(releasesDir, releaseDate, 'fact-ledger.json');
  if (!fs.existsSync(ledgerPath)) return null;
  return JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
}

function extractHeadings(markdownBody) {
  const prose = stripFencedCodeBlocks(markdownBody);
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
  return headings;
}

function extractTermIdsFromMdx(markdownBody) {
  const prose = stripFencedCodeBlocks(markdownBody);
  const ids = new Set();
  for (const m of prose.matchAll(/<Term\s+id=["']([^"']+)["']/g)) {
    ids.add(m[1]);
  }
  return [...ids].sort();
}

function extractTermIdsFromBriefMd(summaryMd) {
  if (typeof summaryMd !== 'string' || !summaryMd) return [];
  const prose = stripFencedCodeBlocks(summaryMd);
  const ids = new Set();
  for (const m of prose.matchAll(/\/glossary\/#([a-z0-9-]+)/gi)) {
    ids.add(m[1].toLowerCase());
  }
  return [...ids].sort();
}

function makeExcerpt(markdownBody, maxLen = 500) {
  const prose = stripInlineCode(stripFencedCodeBlocks(markdownBody))
    .replace(/^import\s+.*$/gm, '')
    .replace(/<Term\b[^>]*>([\s\S]*?)<\/Term>/gi, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return prose.length <= maxLen ? prose : `${prose.slice(0, maxLen).trimEnd()}…`;
}

function toIsoDate(value) {
  if (!value || typeof value !== 'string') return null;
  const m = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : value;
}

function incrementCount(map, key) {
  if (!key) return;
  map[key] = (map[key] || 0) + 1;
}

export function tokenize(text, { dropStopWords = false, dropGenericSiteWords = false } = {}) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const lower = text.toLowerCase();
  const raw = [];
  const hyphenMatches = lower.match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [];
  for (const tok of hyphenMatches) {
    raw.push(tok);
    if (tok.includes('-')) {
      for (const part of tok.split('-')) {
        if (part) raw.push(part);
      }
    }
  }
  const unicodeMatches = lower.match(/[\p{L}\p{N}]+/gu) || [];
  for (const tok of unicodeMatches) {
    if (!/^[a-z0-9]+$/.test(tok)) raw.push(tok);
  }

  const seen = new Set();
  const out = [];
  for (const tok of raw) {
    if (!tok || seen.has(tok)) continue;
    if (dropStopWords && STOP_WORDS.has(tok)) continue;
    if (dropGenericSiteWords && GENERIC_SITE_WORDS.has(tok)) continue;
    seen.add(tok);
    out.push(tok);
  }
  return out;
}

export function formatEntryLinks(entry) {
  const markdownLink = `[${entry.title}](${entry.path})`;
  if (entry.type === 'glossary') {
    return {
      markdownLink,
      briefLink: `[${entry.term}](${entry.path})`,
      manuscriptTag: `[[${entry.id}|${entry.term}]]`,
      mdxTag: `<Term id="${entry.id}">${entry.term}</Term>`,
    };
  }
  return { markdownLink };
}

export function loadContentInventory(opts = {}) {
  const reportsDir = opts.reportsDir ?? REPORTS_DIR;
  const learnDir = opts.learnDir ?? LEARN_DIR;
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;
  const dataDir = opts.dataDir ?? DATA_DIR;
  const releasesDir = opts.releasesDir ?? RELEASES_DIR;

  const reports = listMdxFiles(reportsDir)
    .map((entry) => {
      const { data, body } = parseFrontmatter(entry.raw, entry.file);
      const publishedAt = data.publishedAt ? String(data.publishedAt) : null;
      const itemPath = `/reports/${entry.slug}/`;
      return {
        type: 'report',
        id: entry.slug,
        slug: entry.slug,
        title: String(data.title || entry.slug),
        subtitle: data.subtitle ? String(data.subtitle) : '',
        category: String(data.category || 'Uncategorized'),
        readingTime: data.readingTime ? String(data.readingTime) : '',
        publishedAt,
        date: toIsoDate(publishedAt),
        keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways.map(String) : [],
        metrics: Array.isArray(data.metrics) ? data.metrics : [],
        headings: extractHeadings(body),
        termIds: extractTermIdsFromMdx(body),
        bodyExcerpt: makeExcerpt(body),
        path: itemPath,
        url: `${SITE_ORIGIN}${itemPath}`,
      };
    })
    .sort((a, b) => {
      const d = (b.date || '').localeCompare(a.date || '');
      return d !== 0 ? d : a.slug.localeCompare(b.slug);
    });

  const learn = listMdxFiles(learnDir)
    .map((entry) => {
      const { data, body } = parseFrontmatter(entry.raw, entry.file);
      const publishedAt = data.publishedAt ? String(data.publishedAt) : null;
      const itemPath = `/learn/${entry.slug}/`;
      return {
        type: 'learn',
        id: entry.slug,
        slug: entry.slug,
        title: String(data.title || entry.slug),
        track: String(data.track || 'skeptic'),
        stepOrder: Number(data.stepOrder ?? 0),
        summary: data.summary ? String(data.summary) : '',
        duration: data.duration ? String(data.duration) : '',
        publishedAt,
        date: toIsoDate(publishedAt),
        headings: extractHeadings(body),
        termIds: extractTermIdsFromMdx(body),
        bodyExcerpt: makeExcerpt(body),
        path: itemPath,
        url: `${SITE_ORIGIN}${itemPath}`,
      };
    })
    .sort((a, b) => {
      const tc = (TRACK_ORDER[a.track] ?? 99) - (TRACK_ORDER[b.track] ?? 99);
      if (tc !== 0) return tc;
      if (a.stepOrder !== b.stepOrder) return a.stepOrder - b.stepOrder;
      return a.slug.localeCompare(b.slug);
    });

  const editorialPath = resolveEditorialJsonInDir(dataDir, opts.date);
  let editorial = { releaseDate: null, roastSignals: [], researchBriefs: [] };
  if (editorialPath) {
    editorial = JSON.parse(fs.readFileSync(editorialPath, 'utf8'));
  }
  const releaseDate =
    editorial.releaseDate ||
    (editorialPath ? path.basename(editorialPath).match(/editorial-(\d{4}-\d{2}-\d{2})\.json/)?.[1] : null) ||
    null;

  const roasts = (Array.isArray(editorial.roastSignals) ? editorial.roastSignals : [])
    .map((r) => {
      const publishedAt = r.publishedAt ? String(r.publishedAt) : null;
      const itemPath = `/signals/${r.slug}`;
      return {
        type: 'roast',
        id: String(r.id || r.slug),
        slug: String(r.slug),
        title: String(r.title || r.slug),
        kicker: String(r.kicker || ''),
        verdictStamp: String(r.verdictStamp || ''),
        xHeatScore: Number(r.xHeatScore ?? 0),
        caption: r.caption ? String(r.caption) : '',
        roastBody: r.roastBody ? String(r.roastBody) : '',
        mediaR2Key: r.mediaR2Key ? String(r.mediaR2Key) : null,
        publishedAt,
        date: toIsoDate(publishedAt),
        termIds: [],
        path: itemPath,
        url: `${SITE_ORIGIN}${itemPath}`,
      };
    })
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));

  const briefs = (Array.isArray(editorial.researchBriefs) ? editorial.researchBriefs : [])
    .map((b) => {
      const createdAt = b.createdAt ? String(b.createdAt) : null;
      const itemPath = `/briefs/${b.slug}`;
      const summaryMd = typeof b.summaryMd === 'string' ? b.summaryMd : '';
      return {
        type: 'brief',
        id: String(b.id || b.slug),
        slug: String(b.slug),
        title: String(b.query || b.slug),
        query: String(b.query || b.slug),
        topicTag: String(b.topicTag || ''),
        verdictBadge: String(b.verdictBadge || ''),
        xSentimentScore: Number(b.xSentimentScore ?? 0),
        createdAt,
        date: toIsoDate(createdAt),
        keyRisks: Array.isArray(b.keyRisks) ? b.keyRisks.map(String) : [],
        sources: Array.isArray(b.telemetry?.sources) ? b.telemetry.sources.map(String) : [],
        headings: extractHeadings(summaryMd),
        termIds: extractTermIdsFromBriefMd(summaryMd),
        summaryExcerpt: makeExcerpt(summaryMd),
        path: itemPath,
        url: `${SITE_ORIGIN}${itemPath}`,
      };
    })
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const rawGlossary =
    glossaryPath && fs.existsSync(glossaryPath)
      ? JSON.parse(fs.readFileSync(glossaryPath, 'utf8'))
      : [];

  const glossary = rawGlossary
    .map((t) => {
      const itemPath = `/glossary/#${t.id}`;
      return {
        type: 'glossary',
        id: String(t.id),
        slug: String(t.id),
        title: String(t.term),
        term: String(t.term),
        category: String(t.category || 'Uncategorized'),
        plain_english: String(t.plain_english || ''),
        cynics_translation: String(t.cynics_translation || ''),
        related: Array.isArray(t.related) ? t.related.map(String) : [],
        date: null,
        citedBy: [],
        path: itemPath,
        url: `${SITE_ORIGIN}${itemPath}`,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  // Populate inverted citation index for glossary terms
  const glossaryById = new Map(glossary.map((t) => [t.id, t]));
  for (const entry of [...reports, ...learn, ...briefs]) {
    for (const termId of entry.termIds) {
      const term = glossaryById.get(termId);
      if (term) {
        term.citedBy.push({
          type: entry.type,
          slug: entry.slug,
          title: entry.title,
          path: entry.path,
        });
      }
    }
  }

  const factLedger = loadFactLedgerInDir(releasesDir, releaseDate);
  const recentVisualStyles = factLedger?.visualStyleSlots
    ? Object.entries(factLedger.visualStyleSlots).map(([slug, style]) => ({
        slug,
        style: String(style),
      }))
    : [];

  const allEntries = [...reports, ...learn, ...roasts, ...briefs, ...glossary];
  return {
    releaseDate,
    editorialPath,
    reports,
    learn,
    roasts,
    briefs,
    glossary,
    allEntries,
    recentVisualStyles,
  };
}

export function computeCoverageSummary(inv) {
  const tracks = ['beginner', 'builder', 'skeptic'];
  const learnTracks = {};
  for (const track of tracks) {
    const steps = inv.learn
      .filter((l) => l.track === track)
      .sort((a, b) => a.stepOrder - b.stepOrder || a.slug.localeCompare(b.slug));
    const maxStep = steps.reduce((m, s) => Math.max(m, s.stepOrder), 0);
    const latestDate = steps
      .map((s) => s.date)
      .filter(Boolean)
      .sort()
      .reverse()[0] || null;
    learnTracks[track] = {
      count: steps.length,
      nextStepOrder: maxStep + 1,
      latestDate,
      steps: steps.map((s) => ({
        stepOrder: s.stepOrder,
        slug: s.slug,
        title: s.title,
        publishedAt: s.date,
        path: s.path,
      })),
    };
  }

  const categoryMap = new Map();
  for (const r of inv.reports) {
    const cur = categoryMap.get(r.category) || {
      category: r.category,
      count: 0,
      latestDate: null,
      slugs: [],
    };
    cur.count += 1;
    cur.slugs.push(r.slug);
    if (r.date && (!cur.latestDate || r.date > cur.latestDate)) cur.latestDate = r.date;
    categoryMap.set(r.category, cur);
  }
  const reportCategories = [...categoryMap.values()].sort(
    (a, b) => b.count - a.count || (b.latestDate || '').localeCompare(a.latestDate || '') || a.category.localeCompare(b.category)
  );

  const roastStamps = {};
  const recentRoastStamps = {};
  for (const r of inv.roasts) {
    incrementCount(roastStamps, r.verdictStamp);
    if (inv.releaseDate && r.date === inv.releaseDate) {
      incrementCount(recentRoastStamps, r.verdictStamp);
    }
  }

  const briefVerdicts = {};
  const recentBriefVerdicts = {};
  for (const b of inv.briefs) {
    incrementCount(briefVerdicts, b.verdictBadge);
    if (inv.releaseDate && b.date === inv.releaseDate) {
      incrementCount(recentBriefVerdicts, b.verdictBadge);
    }
  }

  const byCategory = {};
  const orphanTerms = [];
  for (const t of inv.glossary) {
    incrementCount(byCategory, t.category);
    if (t.citedBy.length === 0) {
      orphanTerms.push({
        id: t.id,
        term: t.term,
        category: t.category,
        path: t.path,
      });
    }
  }

  return {
    releaseDate: inv.releaseDate,
    counts: {
      reports: inv.reports.length,
      learn: inv.learn.length,
      roasts: inv.roasts.length,
      briefs: inv.briefs.length,
      glossary: inv.glossary.length,
      total: inv.allEntries.length,
    },
    learnTracks,
    reportCategories,
    verdictDistribution: {
      roastStamps,
      briefVerdicts,
      recentRoastStamps,
      recentBriefVerdicts,
    },
    glossaryCoverage: {
      total: inv.glossary.length,
      byCategory,
      orphanTerms,
    },
    recentVisualStyles: inv.recentVisualStyles,
  };
}

function getEntryCategoryLabel(entry) {
  if (entry.type === 'report') return entry.category;
  if (entry.type === 'learn') return `${entry.track} · Step ${entry.stepOrder}`;
  if (entry.type === 'roast') return entry.kicker || entry.verdictStamp;
  if (entry.type === 'brief') return entry.topicTag || entry.verdictBadge;
  if (entry.type === 'glossary') return entry.category;
  return '';
}

function matchesFilters(entry, opts = {}) {
  const type = opts.type && opts.type !== 'all' ? String(opts.type).toLowerCase() : null;
  if (type && entry.type !== type) return false;
  if (opts.track && (entry.type !== 'learn' || entry.track.toLowerCase() !== String(opts.track).toLowerCase())) {
    return false;
  }
  if (opts.category) {
    const needle = String(opts.category).toLowerCase();
    const hay = [
      entry.category,
      entry.topicTag,
      entry.kicker,
      entry.track,
      entry.verdictStamp,
      entry.verdictBadge,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!hay.includes(needle)) return false;
  }
  if (opts.since) {
    const since = String(opts.since);
    if (!entry.date || entry.date < since) return false;
  }
  return true;
}

function toSummaryRecord(entry) {
  return {
    type: entry.type,
    id: entry.id,
    slug: entry.slug,
    title: entry.title,
    date: entry.date,
    category: getEntryCategoryLabel(entry),
    verdict: entry.verdictStamp || entry.verdictBadge || undefined,
    track: entry.track || undefined,
    stepOrder: entry.type === 'learn' ? entry.stepOrder : undefined,
    path: entry.path,
    url: entry.url,
    ...formatEntryLinks(entry),
  };
}

export function listEntries(inv, opts = {}) {
  let filtered = inv.allEntries.filter((e) => matchesFilters(e, opts));
  if (opts.orphan) {
    filtered = filtered.filter((e) => e.type === 'glossary' && (e.citedBy?.length || 0) === 0);
  }
  const sort = opts.sort ? String(opts.sort).toLowerCase() : null;
  const orderDir = String(opts.order || '').toLowerCase() === 'asc' ? 1 : -1;
  if (sort) {
    filtered = [...filtered].sort((a, b) => {
      if (sort === 'date') {
        const cmp = (a.date || '').localeCompare(b.date || '');
        return cmp !== 0 ? cmp * orderDir : a.slug.localeCompare(b.slug);
      }
      if (sort === 'title') return a.title.localeCompare(b.title) * orderDir;
      if (sort === 'slug') return a.slug.localeCompare(b.slug) * orderDir;
      if (sort === 'score') {
        const sa = Number(a.xHeatScore ?? a.xSentimentScore ?? (a.citedBy?.length ?? 0));
        const sb = Number(b.xHeatScore ?? b.xSentimentScore ?? (b.citedBy?.length ?? 0));
        return sa !== sb ? (sa - sb) * orderDir : a.slug.localeCompare(b.slug);
      }
      if (sort === 'step') {
        const sa = Number(a.stepOrder ?? 999);
        const sb = Number(b.stepOrder ?? 999);
        return sa !== sb ? (sa - sb) * orderDir : a.slug.localeCompare(b.slug);
      }
      return 0;
    });
  }
  const offset = opts.offset && Number.isFinite(Number(opts.offset)) && Number(opts.offset) > 0 ? Number(opts.offset) : 0;
  const limit = opts.limit && Number.isFinite(Number(opts.limit)) && Number(opts.limit) > 0 ? Number(opts.limit) : null;
  const sliced = limit ? filtered.slice(offset, offset + limit) : filtered.slice(offset);
  return sliced.map(toSummaryRecord);
}

function getSearchBuckets(entry) {
  return [
    {
      field: 'slug',
      weight: 8,
      text: `${entry.slug || ''} ${entry.id || ''}`.toLowerCase(),
    },
    {
      field: 'title',
      weight: 6,
      text: `${entry.title || ''} ${entry.term || ''} ${entry.query || ''}`.toLowerCase(),
    },
    {
      field: 'meta',
      weight: 4,
      text: [
        entry.category,
        entry.topicTag,
        entry.kicker,
        entry.track,
        entry.verdictStamp,
        entry.verdictBadge,
        ...(entry.termIds || []),
        ...(entry.related || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    },
    {
      field: 'headings',
      weight: 2,
      text: [
        ...(entry.headings || []),
        entry.subtitle,
        entry.summary,
        entry.caption,
        entry.plain_english,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    },
    {
      field: 'body',
      weight: 1,
      text: [
        entry.bodyExcerpt,
        entry.summaryExcerpt,
        entry.roastBody,
        entry.cynics_translation,
        ...(entry.keyTakeaways || []),
        ...(entry.keyRisks || []),
        ...(entry.sources || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    },
  ];
}

function scoreEntryAgainstTokens(entry, tokens, phraseLower) {
  const buckets = getSearchBuckets(entry);
  let score = 0;
  const matchedTokens = new Set();
  const matchedFields = new Set();

  const slugLower = String(entry.slug || '').toLowerCase();
  const idLower = String(entry.id || '').toLowerCase();
  const titleLower = String(entry.title || '').toLowerCase();

  let exactPhraseHit = false;
  if (phraseLower && phraseLower.length >= 3) {
    if (slugLower === phraseLower || idLower === phraseLower) {
      score += 20;
      exactPhraseHit = true;
      matchedFields.add('exact_id');
    } else if (titleLower.includes(phraseLower) || slugLower.includes(phraseLower)) {
      score += 15;
      exactPhraseHit = true;
      matchedFields.add('phrase');
    }
  }

  for (const tok of tokens) {
    if (!tok) continue;
    let bestWeight = 0;
    let bestField = null;
    for (const bucket of buckets) {
      if (!bucket.text) continue;
      if (bucket.text.includes(tok)) {
        if (bucket.weight > bestWeight) {
          bestWeight = bucket.weight;
          bestField = bucket.field;
        }
      }
    }
    if (bestWeight > 0) {
      score += bestWeight;
      matchedTokens.add(tok);
      matchedFields.add(bestField);
    }
  }

  return {
    score,
    exactPhraseHit,
    matchedTokens: [...matchedTokens],
    matchedFields: [...matchedFields],
  };
}

export function searchInventory(inv, query, opts = {}) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return [];
  const phraseLower = trimmed.toLowerCase();
  const tokens = tokenize(trimmed, { dropStopWords: true });
  const effectiveTokens = tokens.length ? tokens : tokenize(trimmed);
  const limit = opts.limit && Number(opts.limit) > 0 ? Number(opts.limit) : 15;

  const hits = [];
  for (const entry of inv.allEntries) {
    if (!matchesFilters(entry, opts)) continue;
    const scored = scoreEntryAgainstTokens(entry, effectiveTokens, phraseLower);
    if (scored.score > 0) {
      hits.push({
        ...toSummaryRecord(entry),
        score: scored.score,
        matchedTokens: scored.matchedTokens,
        matchedFields: scored.matchedFields,
      });
    }
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const d = (b.date || '').localeCompare(a.date || '');
    return d !== 0 ? d : a.slug.localeCompare(b.slug);
  });

  return hits.slice(0, limit);
}

export function checkTopicOverlapAndLinks(inv, pitch, opts = {}) {
  const trimmed = String(pitch || '').trim();
  if (!trimmed) throw new Error('Pitch/topic string is required for --check');
  const phraseLower = trimmed.toLowerCase();

  // Prefer discriminative tokens; drop generic site words so "AI crypto agent"
  // does not falsely flag every existing BLOCKING article as HIGH_OVERLAP.
  let specificTokens = tokenize(trimmed, {
    dropStopWords: true,
    dropGenericSiteWords: true,
  });
  const usedFallbackGenericTokens = specificTokens.length === 0;
  if (usedFallbackGenericTokens) {
    specificTokens = tokenize(trimmed, { dropStopWords: true });
  }

  const maxArticles = opts.limit && Number(opts.limit) > 0 ? Number(opts.limit) : 10;
  const articleHits = [];
  const glossaryHits = [];

  for (const entry of inv.allEntries) {
    if (!matchesFilters(entry, opts)) continue;
    const scored = scoreEntryAgainstTokens(entry, specificTokens, phraseLower);
    if (scored.score < 4) continue;

    // Coverage only counts discriminative non-generic tokens from the pitch
    // (avoid double-counting split hyphen parts vs canonical token via matched count cap).
    const denom = Math.max(1, specificTokens.length);
    const coverage = Number((scored.matchedTokens.length / denom).toFixed(2));

    if (entry.type === 'glossary') {
      glossaryHits.push({
        ...toSummaryRecord(entry),
        score: scored.score,
        coverage,
        matchedTokens: scored.matchedTokens,
      });
      continue;
    }

    let classification = 'BACKGROUND_ANCHOR';
    if (
      !usedFallbackGenericTokens &&
      (scored.exactPhraseHit || (coverage >= 0.6 && scored.score >= 14))
    ) {
      classification = 'HIGH_OVERLAP';
    } else if (coverage >= 0.3 || scored.score >= 8) {
      classification = 'SERIES_CANDIDATE';
    }

    articleHits.push({
      ...toSummaryRecord(entry),
      classification,
      score: scored.score,
      coverage,
      matchedTokens: scored.matchedTokens,
      matchedFields: scored.matchedFields,
    });
  }

  const rankWeight = { HIGH_OVERLAP: 3, SERIES_CANDIDATE: 2, BACKGROUND_ANCHOR: 1 };
  articleHits.sort((a, b) => {
    if (rankWeight[b.classification] !== rankWeight[a.classification]) {
      return rankWeight[b.classification] - rankWeight[a.classification];
    }
    if (b.score !== a.score) return b.score - a.score;
    return (b.date || '').localeCompare(a.date || '');
  });
  glossaryHits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const highOverlap = articleHits.filter((h) => h.classification === 'HIGH_OVERLAP');
  const seriesCandidates = articleHits.filter((h) => h.classification === 'SERIES_CANDIDATE');
  const backgroundAnchors = articleHits.filter((h) => h.classification === 'BACKGROUND_ANCHOR');

  let riskLevel = 'CLEAR';
  let recommendation = 'No strong overlap detected. Safe to develop as a fresh direction.';
  if (highOverlap.length > 0) {
    riskLevel = 'HIGH_OVERLAP';
    recommendation =
      'Strong angle overlap detected — differentiate the thesis/mechanism or frame explicitly as a dated sequel/update linking the existing piece(s).';
  } else if (seriesCandidates.length > 0) {
    riskLevel = 'ADJACENT_SERIES';
    recommendation =
      'Adjacent coverage exists. Cross-link the candidate pieces below and pitch as a clear continuation or orthogonal angle.';
  } else if (usedFallbackGenericTokens) {
    riskLevel = 'TOO_GENERIC';
    recommendation =
      'Query contains only generic site-wide terms (e.g., AI, crypto, agent). Re-run with specific protocols, events, or mechanisms.';
  }

  const summary = computeCoverageSummary(inv);
  const matchingCategories = summary.reportCategories.filter((c) =>
    specificTokens.some((t) => c.category.toLowerCase().includes(t))
  );

  return {
    pitch: trimmed,
    specificTokens,
    riskLevel,
    recommendation,
    highOverlap: highOverlap.slice(0, maxArticles),
    seriesCandidates: seriesCandidates.slice(0, maxArticles),
    backgroundAnchors: backgroundAnchors.slice(0, maxArticles),
    internalLinks: {
      articles: articleHits.slice(0, maxArticles).map((h) => ({
        type: h.type,
        slug: h.slug,
        title: h.title,
        path: h.path,
        markdownLink: h.markdownLink,
      })),
      glossary: glossaryHits.slice(0, 8).map((g) => ({
        id: g.id,
        term: g.title,
        category: g.category,
        path: g.path,
        manuscriptTag: g.manuscriptTag,
        mdxTag: g.mdxTag,
        briefLink: g.briefLink,
      })),
    },
    continuityHints: {
      nextLearnSteps: {
        beginner: summary.learnTracks.beginner.nextStepOrder,
        builder: summary.learnTracks.builder.nextStepOrder,
        skeptic: summary.learnTracks.skeptic.nextStepOrder,
      },
      matchingReportCategories: matchingCategories,
      latestReleaseDate: summary.releaseDate,
      recentVerdictBalance: {
        roastStamps: summary.verdictDistribution.recentRoastStamps,
        briefVerdicts: summary.verdictDistribution.recentBriefVerdicts,
      },
    },
  };
}

export function inspectEntry(inv, slugOrId) {
  const needle = String(slugOrId || '').trim();
  if (!needle) return null;
  const lower = needle.toLowerCase();

  let target =
    inv.allEntries.find((e) => e.slug === needle || e.id === needle) ||
    inv.allEntries.find((e) => e.slug.toLowerCase() === lower || e.id.toLowerCase() === lower);
  if (!target) return null;

  const targetTerms = new Set(target.termIds || []);
  const relatedEntries = [];
  if (target.type !== 'glossary') {
    for (const other of inv.allEntries) {
      if (other.type === 'glossary') continue;
      if (other.type === target.type && other.slug === target.slug) continue;
      let sharedTerms = 0;
      for (const tid of other.termIds || []) {
        if (targetTerms.has(tid)) sharedTerms += 1;
      }
      const sameCategory =
        (target.category && other.category && target.category === other.category) ||
        (target.track && other.track && target.track === other.track);
      if (sharedTerms >= 2 || (sameCategory && other.type === target.type)) {
        relatedEntries.push({
          type: other.type,
          slug: other.slug,
          title: other.title,
          path: other.path,
          sharedTerms,
          sameCategory: Boolean(sameCategory),
          markdownLink: formatEntryLinks(other).markdownLink,
        });
      }
    }
    relatedEntries.sort(
      (a, b) => b.sharedTerms - a.sharedTerms || Number(b.sameCategory) - Number(a.sameCategory) || a.slug.localeCompare(b.slug)
    );
  }

  return {
    ...target,
    ...formatEntryLinks(target),
    relatedEntries: relatedEntries.slice(0, 8),
  };
}
