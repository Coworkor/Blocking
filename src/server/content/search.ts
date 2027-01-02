import { GLOSSARY_TERMS } from '../../data/glossary';
import {
  buildStaticSearchEntryFromMdx,
  parseMdxFrontmatter,
  type StaticArticleSearchEntry,
} from '../../lib/clean-markdown';
import { searchListedBriefs, searchRoastSignals } from '../db/content';
import type { AppBindings } from '../types';

export type SearchCollectionType = 'report' | 'learn' | 'glossary' | 'roast' | 'brief';

export interface UnifiedSearchResult {
  type: SearchCollectionType;
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  snippet: string;
  category: string;
  path: string;
  url: string;
  mdUrl?: string;
  score: number;
  publishedAt?: string;
  badge?: string;
}

interface SearchCandidate {
  type: SearchCollectionType;
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  path: string;
  url: string;
  mdUrl?: string;
  publishedAt?: string;
  badge?: string;
  fields: Array<{ weight: number; text: string }>;
  rawSnippet: string;
  fallbackSnippet?: string;
  sqlBodyMatched?: boolean;
}

const SITE_ORIGIN = 'https://blocking.net';
const SEARCH_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'how', 'why', 'are', 'was', 'into',
  'about', 'your', 'can', 'will', 'all', 'has', 'have', 'not', 'but',
]);

let cachedStaticArticles: StaticArticleSearchEntry[] | null = null;
let cachedStaticCandidates: SearchCandidate[] | null = null;
let cachedGlossaryCandidates: SearchCandidate[] | null = null;

function tokenizeQuery(query: string): string[] {
  const normalized = query.toLowerCase().trim();
  if (!normalized) return [];
  const rawTokens = normalized
    .replace(/[^a-z0-9.\-+#/ ]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !SEARCH_STOP_WORDS.has(t));

  const seen = new Set<string>();
  const out: string[] = [];
  for (const tok of rawTokens) {
    if (!seen.has(tok)) {
      seen.add(tok);
      out.push(tok);
    }
    for (const part of tok.split(/[-/]/)) {
      if (part.length >= 2 && !SEARCH_STOP_WORDS.has(part) && !seen.has(part)) {
        seen.add(part);
        out.push(part);
      }
    }
  }
  return out.slice(0, 8);
}

function buildSnippet(raw: string, maxLen = 190, tokens: string[] = []): string {
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;

  if (tokens.length > 0) {
    const lower = cleaned.toLowerCase();
    let bestIdx = -1;
    for (const tok of tokens) {
      const idx = lower.indexOf(tok);
      if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
        bestIdx = idx;
      }
    }
    if (bestIdx > 120) {
      const start = Math.max(0, bestIdx - Math.floor(maxLen / 3));
      const end = Math.min(cleaned.length, start + maxLen);
      const slice = cleaned.slice(start, end).trim();
      return `${start > 0 ? '…' : ''}${slice}${end < cleaned.length ? '…' : ''}`;
    }
  }

  return `${cleaned.slice(0, maxLen).trimEnd()}…`;
}

function makeWordBoundaryRegex(tok: string): RegExp {
  const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, 'i');
}

function containsToken(textLower: string, tok: string): boolean {
  if (tok.length <= 3) {
    return makeWordBoundaryRegex(tok).test(textLower);
  }
  return textLower.includes(tok);
}

function scoreCandidate(cand: SearchCandidate, fullQueryLower: string, tokens: string[]): number {
  if (!fullQueryLower) {
    const recencyBoost = cand.publishedAt ? Date.parse(cand.publishedAt) / 1e13 : 0;
    return 1 + recencyBoost;
  }

  let score = 0;
  const titleLower = cand.title.toLowerCase();
  const slugLower = cand.slug.toLowerCase();

  if (slugLower === fullQueryLower || titleLower === fullQueryLower) score += 80;
  else if (fullQueryLower.length >= 3 && titleLower.includes(fullQueryLower)) score += 36;
  else if (fullQueryLower.length >= 3 && slugLower.includes(fullQueryLower)) score += 28;

  let matchedTokenCount = 0;
  for (const tok of tokens) {
    let bestFieldScore = 0;
    for (const bucket of cand.fields) {
      if (bucket.text && containsToken(bucket.text, tok)) {
        if (bucket.weight > bestFieldScore) bestFieldScore = bucket.weight;
      }
    }
    if (bestFieldScore > 0) {
      matchedTokenCount++;
      score += bestFieldScore;
    }
  }

  if (tokens.length >= 2 && matchedTokenCount === tokens.length) {
    score += 18;
  }
  if (score === 0 && cand.sqlBodyMatched) {
    score = 2;
  }
  return score;
}

async function loadStaticArticles(
  env?: Partial<AppBindings>,
  origin?: string
): Promise<{ entries: StaticArticleSearchEntry[]; degraded: boolean }> {
  if (cachedStaticArticles && cachedStaticArticles.length > 0) {
    return { entries: cachedStaticArticles, degraded: false };
  }

  // In Cloudflare Workers (`env?.ASSETS` present), never fall through to `node:fs`
  // or poison the isolate cache with `[]` on transient ASSETS failures.
  if (env?.ASSETS) {
    try {
      const assetOrigin = origin || env.SITE_URL || SITE_ORIGIN;
      const res = await env.ASSETS.fetch(new URL('/search-index.json', assetOrigin));
      if (res.ok) {
        const parsed = (await res.json()) as StaticArticleSearchEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          cachedStaticArticles = parsed;
          return { entries: parsed, degraded: false };
        }
      }
    } catch (err) {
      console.warn(
        JSON.stringify({
          event: 'search_index_asset_load_failed',
          message: err instanceof Error ? err.message : String(err),
        })
      );
    }
    return { entries: [], degraded: true };
  }

  // Guarded Node CLI fallback (`hono request`, `node --test`) — 0 bytes bundled into Workers
  try {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const entries: StaticArticleSearchEntry[] = [];
    for (const [kind, dir] of [
      ['report', 'reports'],
      ['learn', 'learn'],
    ] as const) {
      const fullDir = path.join(process.cwd(), 'src', 'content', dir);
      if (!fs.existsSync(fullDir)) continue;
      for (const file of fs.readdirSync(fullDir)) {
        if (!file.endsWith('.mdx')) continue;
        const slug = file.slice(0, -4);
        const raw = fs.readFileSync(path.join(fullDir, file), 'utf8');
        const { data, body } = parseMdxFrontmatter(raw);
        entries.push(buildStaticSearchEntryFromMdx(kind, slug, data, body));
      }
    }
    if (entries.length > 0) {
      cachedStaticArticles = entries;
    }
    return { entries, degraded: false };
  } catch {
    return { entries: [], degraded: true };
  }
}

function getGlossaryCandidates(): SearchCandidate[] {
  if (cachedGlossaryCandidates) return cachedGlossaryCandidates;
  const candidates: SearchCandidate[] = [];
  for (const term of GLOSSARY_TERMS) {
    const itemPath = `/glossary/#${term.id}`;
    candidates.push({
      type: 'glossary',
      id: term.id,
      slug: term.id,
      title: term.term,
      subtitle: term.category,
      category: term.category,
      path: itemPath,
      url: `${SITE_ORIGIN}${itemPath}`,
      badge: term.category,
      rawSnippet: term.plain_english,
      fallbackSnippet: term.cynics_translation,
      fields: [
        { weight: 18, text: term.term.toLowerCase() },
        { weight: 16, text: term.id.toLowerCase() },
        { weight: 8, text: term.category.toLowerCase() },
        { weight: 6, text: term.plain_english.toLowerCase() },
        { weight: 4, text: term.cynics_translation.toLowerCase() },
        { weight: 5, text: (term.related ?? []).join(' ').toLowerCase() },
      ],
    });
  }
  cachedGlossaryCandidates = candidates;
  return candidates;
}

async function getStaticArticleCandidates(
  env?: Partial<AppBindings>,
  origin?: string
): Promise<{ candidates: SearchCandidate[]; degraded: boolean }> {
  if (cachedStaticCandidates) {
    return { candidates: cachedStaticCandidates, degraded: false };
  }
  const { entries: articles, degraded } = await loadStaticArticles(env, origin);
  const candidates: SearchCandidate[] = [];

  for (const item of articles) {
    candidates.push({
      type: item.type,
      id: item.slug,
      slug: item.slug,
      title: item.title,
      subtitle: item.subtitle,
      category: item.category,
      path: item.path,
      url: item.url,
      mdUrl: `${SITE_ORIGIN}/${item.type === 'report' ? 'reports' : 'learn'}/${item.slug}.md`,
      publishedAt: item.publishedAt || undefined,
      badge: item.type === 'report' ? item.category : `${String(item.track || 'GUIDE').toUpperCase()} · STEP ${item.stepOrder ?? 1}`,
      rawSnippet: item.subtitle || item.keyTakeaways.join(' ') || item.bodyExcerpt,
      fallbackSnippet: item.bodyExcerpt,
      fields: [
        { weight: 16, text: item.title.toLowerCase() },
        { weight: 15, text: item.slug.toLowerCase() },
        { weight: 11, text: item.headings.join(' ').toLowerCase() },
        { weight: 10, text: item.termIds.join(' ').toLowerCase() },
        { weight: 9, text: `${item.category} ${item.subtitle}`.toLowerCase() },
        { weight: 6, text: item.keyTakeaways.join(' ').toLowerCase() },
        { weight: 3, text: item.bodyExcerpt.toLowerCase() },
      ],
    });
  }

  if (articles.length > 0) {
    cachedStaticCandidates = candidates;
  }
  return { candidates, degraded };
}

export async function searchBlockingCorpusWithMeta(
  env: Partial<AppBindings> | undefined,
  query: string,
  opts: {
    types?: SearchCollectionType[];
    limit?: number;
    origin?: string;
  } = {}
): Promise<{ results: UnifiedSearchResult[]; degraded: boolean }> {
  const fullQueryLower = query.trim().toLowerCase();
  const tokens = tokenizeQuery(query);
  const limit = Math.min(40, Math.max(1, Math.floor(opts.limit ?? 12)));
  const allowedTypes =
    opts.types && opts.types.length > 0 ? new Set<SearchCollectionType>(opts.types) : null;

  const needsStaticArticles =
    !allowedTypes || allowedTypes.has('report') || allowedTypes.has('learn');
  const needsGlossary = !allowedTypes || allowedTypes.has('glossary');

  let degraded = false;
  const candidates: SearchCandidate[] = [];

  if (needsStaticArticles) {
    const staticLoaded = await getStaticArticleCandidates(env, opts.origin);
    if (staticLoaded.degraded) degraded = true;
    for (const c of staticLoaded.candidates) {
      if (!allowedTypes || allowedTypes.has(c.type)) {
        candidates.push(c);
      }
    }
  }

  if (needsGlossary) {
    candidates.push(...getGlossaryCandidates());
  }

  const db = env?.DB;
  if (db) {
    const shouldLoadRoasts = !allowedTypes || allowedTypes.has('roast');
    const shouldLoadBriefs = !allowedTypes || allowedTypes.has('brief');

    const [roastsRes, briefsRes] = await Promise.allSettled([
      shouldLoadRoasts ? searchRoastSignals(db, tokens, 60) : Promise.resolve([]),
      shouldLoadBriefs ? searchListedBriefs(db, tokens, 60) : Promise.resolve([]),
    ]);

    if (shouldLoadRoasts && roastsRes.status === 'rejected') degraded = true;
    if (shouldLoadBriefs && briefsRes.status === 'rejected') degraded = true;

    if (roastsRes.status === 'fulfilled') {
      for (const r of roastsRes.value) {
        const itemPath = `/signals/${r.slug}`;
        candidates.push({
          type: 'roast',
          id: r.slug,
          slug: r.slug,
          title: r.title,
          subtitle: r.kicker,
          category: 'Daily Roast',
          path: itemPath,
          url: `${SITE_ORIGIN}${itemPath}`,
          mdUrl: `${SITE_ORIGIN}/signals/${r.slug}.md`,
          publishedAt: r.publishedAt,
          badge: r.verdictStamp,
          rawSnippet: r.caption || r.bodyExcerpt,
          fallbackSnippet: r.bodyExcerpt,
          sqlBodyMatched: tokens.length > 0,
          fields: [
            { weight: 16, text: r.title.toLowerCase() },
            { weight: 14, text: r.slug.toLowerCase() },
            { weight: 10, text: `${r.kicker} ${r.verdictStamp}`.toLowerCase() },
            { weight: 6, text: (r.caption ?? '').toLowerCase() },
            { weight: 4, text: r.bodyExcerpt.toLowerCase() },
          ],
        });
      }
    }

    if (briefsRes.status === 'fulfilled') {
      for (const b of briefsRes.value) {
        const itemPath = `/briefs/${b.slug}`;
        candidates.push({
          type: 'brief',
          id: b.slug,
          slug: b.slug,
          title: b.query,
          subtitle: b.topicTag,
          category: b.topicTag,
          path: itemPath,
          url: `${SITE_ORIGIN}${itemPath}`,
          mdUrl: `${SITE_ORIGIN}/briefs/${b.slug}.md`,
          publishedAt: b.createdAt,
          badge: b.verdictBadge,
          rawSnippet: b.keyRisks.join(' · ') || b.summaryExcerpt,
          fallbackSnippet: b.summaryExcerpt,
          sqlBodyMatched: tokens.length > 0,
          fields: [
            { weight: 16, text: b.query.toLowerCase() },
            { weight: 14, text: b.slug.toLowerCase() },
            { weight: 10, text: `${b.topicTag} ${b.verdictBadge}`.toLowerCase() },
            { weight: 6, text: b.keyRisks.join(' ').toLowerCase() },
            { weight: 4, text: b.summaryExcerpt.toLowerCase() },
          ],
        });
      }
    }
  }

  const scored: UnifiedSearchResult[] = [];
  for (const cand of candidates) {
    const score = scoreCandidate(cand, fullQueryLower, tokens);
    if (fullQueryLower && score <= 0) continue;
    const fallback = cand.fallbackSnippet || '';
    const snippetSource =
      tokens.length > 0 &&
      !tokens.some((tok) => cand.rawSnippet.toLowerCase().includes(tok)) &&
      fallback &&
      tokens.some((tok) => fallback.toLowerCase().includes(tok))
        ? fallback
        : cand.rawSnippet;
    scored.push({
      type: cand.type,
      id: cand.id,
      slug: cand.slug,
      title: cand.title,
      subtitle: cand.subtitle,
      snippet: buildSnippet(snippetSource, 190, tokens),
      category: cand.category,
      path: cand.path,
      url: cand.url,
      ...(cand.mdUrl ? { mdUrl: cand.mdUrl } : {}),
      score: Number(score.toFixed(2)),
      ...(cand.publishedAt ? { publishedAt: cand.publishedAt } : {}),
      ...(cand.badge ? { badge: cand.badge } : {}),
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.publishedAt || '').localeCompare(a.publishedAt || '');
  });

  return { results: scored.slice(0, limit), degraded };
}

export async function searchBlockingCorpus(
  env: Partial<AppBindings> | undefined,
  query: string,
  opts: {
    types?: SearchCollectionType[];
    limit?: number;
    origin?: string;
  } = {}
): Promise<UnifiedSearchResult[]> {
  return (await searchBlockingCorpusWithMeta(env, query, opts)).results;
}

/** Test helper to reset isolate cache between fixture runs. */
export function _resetSearchIndexCacheForTests(): void {
  cachedStaticArticles = null;
  cachedStaticCandidates = null;
  cachedGlossaryCandidates = null;
}
