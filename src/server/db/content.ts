import type { PublicBriefDto, PublicBriefTelemetry } from '../../lib/api-contracts';
import type { ResearchBriefRecord, RoastSignalRecord } from '../types';
import { randomHex, randomId, slugify } from '../security/crypto';

export async function listRoastSignals(
  db: D1Database,
  limit = 20,
  includeDrafts = false
): Promise<RoastSignalRecord[]> {
  const safeLimit = Number.isFinite(limit) ? Math.min(500, Math.max(1, Math.floor(limit))) : 20;
  const sql = includeDrafts
    ? `SELECT * FROM roast_signals ORDER BY published_at DESC LIMIT ?`
    : `SELECT * FROM roast_signals WHERE status = 'published' ORDER BY published_at DESC LIMIT ?`;
  const res = await db.prepare(sql).bind(safeLimit).all<Record<string, unknown>>();
  return (res.results ?? []).map(mapRoastRow);
}

export async function countPublishedRoasts(db: D1Database): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM roast_signals WHERE status = 'published'`)
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

export async function getRoastBySlug(
  db: D1Database,
  slug: string,
  includeDrafts = false
): Promise<RoastSignalRecord | null> {
  const sql = includeDrafts
    ? `SELECT * FROM roast_signals WHERE slug = ? LIMIT 1`
    : `SELECT * FROM roast_signals WHERE slug = ? AND status = 'published' LIMIT 1`;
  const row = await db.prepare(sql).bind(slug).first<Record<string, unknown>>();
  return row ? mapRoastRow(row) : null;
}

export async function upsertRoastSignal(
  db: D1Database,
  input: {
    id?: string;
    slug: string;
    title: string;
    kicker: string;
    roastBody: string;
    verdictStamp: string;
    xHeatScore: number;
    caption?: string | null;
    cartoonPrompt: string;
    mediaR2Key: string | null;
    mediaType?: string;
    sourceXUrls?: string[];
    status: 'draft' | 'published';
    origin?: 'editorial' | 'admin';
    publishedAt?: string;
  }
): Promise<RoastSignalRecord> {
  const id = input.id ?? randomId('roast');
  const publishedAt = input.publishedAt ?? new Date().toISOString();
  const origin = input.origin ?? 'admin';
  const storedPrompt = encodeRoastPromptWithCaption(input.cartoonPrompt, input.caption);
  const row = await db
    .prepare(
      `INSERT INTO roast_signals (id, slug, title, kicker, roast_body, verdict_stamp, x_heat_score, caption, cartoon_prompt, media_r2_key, media_type, source_x_urls, status, origin, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         title = excluded.title,
         kicker = excluded.kicker,
         roast_body = excluded.roast_body,
         verdict_stamp = excluded.verdict_stamp,
         x_heat_score = excluded.x_heat_score,
         caption = COALESCE(excluded.caption, roast_signals.caption),
         cartoon_prompt = excluded.cartoon_prompt,
         media_r2_key = COALESCE(excluded.media_r2_key, roast_signals.media_r2_key),
         media_type = excluded.media_type,
         source_x_urls = excluded.source_x_urls,
         status = excluded.status,
         origin = excluded.origin,
         published_at = excluded.published_at
       RETURNING *`
    )
    .bind(
      id,
      input.slug,
      input.title,
      input.kicker,
      input.roastBody,
      input.verdictStamp,
      input.xHeatScore,
      input.caption?.trim() || null,
      storedPrompt,
      input.mediaR2Key,
      input.mediaType ?? 'image',
      JSON.stringify(input.sourceXUrls ?? []),
      input.status,
      origin,
      publishedAt
    )
    .first<Record<string, unknown>>();

  if (!row) throw new Error('Failed to persist roast signal');
  return mapRoastRow(row);
}

export async function listPublicBriefs(
  db: D1Database,
  limit = 24,
  editorialOnly = false,
  includeUnlisted = false
): Promise<ResearchBriefRecord[]> {
  const safeLimit = Number.isFinite(limit) ? Math.min(500, Math.max(1, Math.floor(limit))) : 24;
  const sql = editorialOnly
    ? `SELECT * FROM research_briefs WHERE is_public = 1 AND is_listed = 1 AND author_user_id = 'max-block' ORDER BY created_at DESC LIMIT ?`
    : includeUnlisted
      ? `SELECT * FROM research_briefs WHERE is_public = 1 ORDER BY created_at DESC LIMIT ?`
      : `SELECT * FROM research_briefs WHERE is_public = 1 AND is_listed = 1 ORDER BY created_at DESC LIMIT ?`;
  const res = await db.prepare(sql).bind(safeLimit).all<Record<string, unknown>>();
  return (res.results ?? []).map(mapBriefRow);
}

export async function listUserBriefs(
  db: D1Database,
  authorUserId: string,
  limit = 20
): Promise<ResearchBriefRecord[]> {
  if (!authorUserId) return [];
  const safeLimit = Number.isFinite(limit) ? Math.min(40, Math.max(1, Math.floor(limit))) : 20;
  const res = await db
    .prepare(
      `SELECT * FROM research_briefs
       WHERE author_user_id = ? AND is_public = 1
       ORDER BY created_at DESC LIMIT ?`
    )
    .bind(authorUserId, safeLimit)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapBriefRow);
}

export async function setBriefModerationState(
  db: D1Database,
  slug: string,
  state: 'featured' | 'unlisted' | 'hidden'
): Promise<ResearchBriefRecord | null> {
  const isPublic = state === 'hidden' ? 0 : 1;
  const isListed = state === 'featured' ? 1 : 0;
  const row = await db
    .prepare(
      `UPDATE research_briefs SET is_public = ?, is_listed = ? WHERE slug = ? RETURNING *`
    )
    .bind(isPublic, isListed, slug)
    .first<Record<string, unknown>>();
  return row ? mapBriefRow(row) : null;
}

export async function getBriefBySlug(
  db: D1Database,
  slug: string,
  includePrivate = false
): Promise<ResearchBriefRecord | null> {
  const sql = includePrivate
    ? `SELECT * FROM research_briefs WHERE slug = ? LIMIT 1`
    : `SELECT * FROM research_briefs WHERE slug = ? AND is_public = 1 LIMIT 1`;
  const row = await db.prepare(sql).bind(slug).first<Record<string, unknown>>();
  return row ? mapBriefRow(row) : null;
}

export async function findRecentBriefByQuery(
  db: D1Database,
  query: string,
  ttlHours = 6,
  viewerUserId?: string | null
): Promise<ResearchBriefRecord | null> {
  const queryNorm = query.trim().toLowerCase();
  const normalizedSlug = slugify(query);
  const cutoff = new Date(Date.now() - ttlHours * 3600 * 1000).toISOString();

  if (viewerUserId) {
    const row = await db
      .prepare(
        `SELECT * FROM research_briefs
         WHERE is_public = 1
           AND (is_listed = 1 OR author_user_id = ?)
           AND (query_norm = ? OR slug = ?)
           AND created_at >= ?
         ORDER BY is_listed DESC, created_at DESC LIMIT 1`
      )
      .bind(viewerUserId, queryNorm, normalizedSlug, cutoff)
      .first<Record<string, unknown>>();
    return row ? mapBriefRow(row) : null;
  }

  const row = await db
    .prepare(
      `SELECT * FROM research_briefs
       WHERE is_public = 1
         AND is_listed = 1
         AND (query_norm = ? OR slug = ?)
         AND created_at >= ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .bind(queryNorm, normalizedSlug, cutoff)
    .first<Record<string, unknown>>();
  return row ? mapBriefRow(row) : null;
}

/**
 * Community unlisted briefs ALWAYS receive an unguessable 64-bit random hex suffix
 * (zero slug enumeration & zero check-then-insert TOCTOU race).
 */
export async function saveResearchBrief(
  db: D1Database,
  input: {
    slug?: string;
    query: string;
    topicTag: string;
    verdictBadge: string;
    summaryMd: string;
    xSentimentScore: number;
    keyRisks: string[];
    telemetry: Record<string, unknown>;
    isPublic?: boolean;
    isListed?: boolean;
    authorUserId?: string | null;
  }
): Promise<ResearchBriefRecord> {
  const isPublic = input.isPublic === false ? 0 : 1;
  const defaultListed = input.authorUserId === 'max-block';
  const isListed = isPublic === 0 ? 0 : (input.isListed ?? defaultListed) ? 1 : 0;

  const baseSlug = slugify(input.slug ?? input.query).slice(0, 48);
  let finalSlug = isListed === 1 ? baseSlug : `${baseSlug}-${randomHex(8)}`;
  if (isListed === 1) {
    const existing = await getBriefBySlug(db, baseSlug, true);
    if (existing) finalSlug = `${baseSlug}-${randomHex(4)}`;
  }

  const id = randomId('brief');
  const createdAt = new Date().toISOString();
  const queryNorm = input.query.trim().toLowerCase();

  const row = await db
    .prepare(
      `INSERT INTO research_briefs (id, slug, query, query_norm, topic_tag, verdict_badge, summary_md, x_sentiment_score, key_risks_json, telemetry_json, is_public, is_listed, author_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    )
    .bind(
      id,
      finalSlug,
      input.query.trim(),
      queryNorm,
      input.topicTag,
      input.verdictBadge,
      input.summaryMd,
      Math.max(0, Math.min(100, Math.round(input.xSentimentScore))),
      JSON.stringify(input.keyRisks),
      JSON.stringify(input.telemetry),
      isPublic,
      isListed,
      input.authorUserId ?? null,
      createdAt
    )
    .first<Record<string, unknown>>();

  if (!row) throw new Error('Failed to save research brief');
  return mapBriefRow(row);
}

export async function recordSubscriber(
  db: D1Database,
  email: string,
  source = 'dispatch'
): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanSource = source.trim().slice(0, 64) || 'dispatch';
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO subscribers (id, email, source, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(email) DO NOTHING`
    )
    .bind(randomId('sub'), cleanEmail, cleanSource, now)
    .run();
}

export interface SearchableRoastProjection {
  slug: string;
  title: string;
  kicker: string;
  verdictStamp: string;
  caption: string | null;
  bodyExcerpt: string;
  publishedAt: string;
}

export interface SearchableBriefProjection {
  slug: string;
  query: string;
  topicTag: string;
  verdictBadge: string;
  keyRisks: string[];
  summaryExcerpt: string;
  createdAt: string;
}

function escapeLike(tok: string): string {
  return tok.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/**
 * Narrow column-projected SQL LIKE pre-filter (eliminates 30-row cliff & `SELECT *` bloat without FTS5 triggers).
 */
export async function searchRoastSignals(
  db: D1Database,
  tokens: string[],
  limit = 60
): Promise<SearchableRoastProjection[]> {
  const safeLimit = Math.min(80, Math.max(1, Math.floor(limit)));
  const cleanTokens = tokens.slice(0, 4).filter((t) => t.length >= 2);
  const excerptLen = cleanTokens.length > 0 ? 2400 : 280;
  let sql = `SELECT slug, title, kicker, verdict_stamp, caption, substr(roast_body, 1, ${excerptLen}) AS body_excerpt, published_at
             FROM roast_signals
             WHERE status = 'published'`;
  const params: string[] = [];

  if (cleanTokens.length > 0) {
    const clauses = cleanTokens.map(
      () =>
        `(lower(title) LIKE ? ESCAPE '\\' OR lower(kicker) LIKE ? ESCAPE '\\' OR lower(verdict_stamp) LIKE ? ESCAPE '\\' OR lower(COALESCE(caption, '')) LIKE ? ESCAPE '\\' OR lower(roast_body) LIKE ? ESCAPE '\\')`
    );
    sql += ` AND (${clauses.join(' OR ')})`;
    for (const tok of cleanTokens) {
      const pat = `%${escapeLike(tok.toLowerCase())}%`;
      params.push(pat, pat, pat, pat, pat);
    }
  }
  sql += ` ORDER BY published_at DESC LIMIT ?`;

  const res = await db
    .prepare(sql)
    .bind(...params, safeLimit)
    .all<Record<string, unknown>>();

  return (res.results ?? []).map((r) => ({
    slug: String(r.slug),
    title: String(r.title),
    kicker: String(r.kicker),
    verdictStamp: String(r.verdict_stamp),
    caption: r.caption ? String(r.caption) : null,
    bodyExcerpt: String(r.body_excerpt ?? ''),
    publishedAt: String(r.published_at),
  }));
}

export async function searchListedBriefs(
  db: D1Database,
  tokens: string[],
  limit = 60
): Promise<SearchableBriefProjection[]> {
  const safeLimit = Math.min(80, Math.max(1, Math.floor(limit)));
  const cleanTokens = tokens.slice(0, 4).filter((t) => t.length >= 2);
  const excerptLen = cleanTokens.length > 0 ? 8000 : 450;
  let sql = `SELECT slug, query, topic_tag, verdict_badge, key_risks_json, substr(summary_md, 1, ${excerptLen}) AS summary_excerpt, created_at
             FROM research_briefs
             WHERE is_public = 1 AND is_listed = 1`;
  const params: string[] = [];

  if (cleanTokens.length > 0) {
    const clauses = cleanTokens.map(
      () =>
        `(lower(query) LIKE ? ESCAPE '\\' OR lower(topic_tag) LIKE ? ESCAPE '\\' OR lower(verdict_badge) LIKE ? ESCAPE '\\' OR lower(summary_md) LIKE ? ESCAPE '\\')`
    );
    sql += ` AND (${clauses.join(' OR ')})`;
    for (const tok of cleanTokens) {
      const pat = `%${escapeLike(tok.toLowerCase())}%`;
      params.push(pat, pat, pat, pat);
    }
  }
  sql += ` ORDER BY created_at DESC LIMIT ?`;

  const res = await db
    .prepare(sql)
    .bind(...params, safeLimit)
    .all<Record<string, unknown>>();

  return (res.results ?? []).map((r) => {
    let keyRisks: string[] = [];
    try {
      keyRisks = JSON.parse(String(r.key_risks_json ?? '[]'));
    } catch {
      keyRisks = [];
    }
    return {
      slug: String(r.slug),
      query: String(r.query),
      topicTag: String(r.topic_tag),
      verdictBadge: String(r.verdict_badge),
      keyRisks,
      summaryExcerpt: String(r.summary_excerpt ?? ''),
      createdAt: String(r.created_at),
    };
  });
}

export async function getAdminStatsSummary(
  db: D1Database,
  opts?: { roastsLimit?: number; roastsOffset?: number; briefsLimit?: number; briefsOffset?: number }
): Promise<{
  counts: {
    roasts: number;
    publishedRoasts: number;
    draftRoasts: number;
    briefs: number;
    unlistedBriefs: number;
    hiddenBriefs: number;
    subscribers: number;
    users: number;
  };
  roasts: Array<{
    slug: string;
    title: string;
    status: string;
    origin: string;
    verdictStamp: string;
    mediaR2Key: string | null;
    publishedAt: string;
  }>;
  briefs: Array<{
    slug: string;
    query: string;
    topicTag: string;
    verdictBadge: string;
    isPublic: boolean;
    isListed: boolean;
    authorUserId: string | null;
    createdAt: string;
  }>;
}> {
  const roastsLimit = Math.min(100, Math.max(1, Math.floor(opts?.roastsLimit ?? 30)));
  const roastsOffset = Math.max(0, Math.floor(opts?.roastsOffset ?? 0));
  const briefsLimit = Math.min(100, Math.max(1, Math.floor(opts?.briefsLimit ?? 30)));
  const briefsOffset = Math.max(0, Math.floor(opts?.briefsOffset ?? 0));

  const results = await db.batch([
    db.prepare(
      `SELECT
         (SELECT COUNT(*) FROM roast_signals) AS roasts_total,
         (SELECT COUNT(*) FROM roast_signals WHERE status = 'published') AS roasts_pub,
         (SELECT COUNT(*) FROM roast_signals WHERE status != 'published') AS roasts_draft,
         (SELECT COUNT(*) FROM research_briefs WHERE is_public = 1 AND is_listed = 1) AS briefs_listed,
         (SELECT COUNT(*) FROM research_briefs WHERE is_public = 1 AND is_listed = 0) AS briefs_unlisted,
         (SELECT COUNT(*) FROM research_briefs WHERE is_public = 0) AS briefs_hidden,
         (SELECT COUNT(*) FROM subscribers) AS subs_total,
         (SELECT COUNT(*) FROM users) AS users_total`
    ),
    db
      .prepare(
        `SELECT slug, title, status, origin, verdict_stamp, media_r2_key, published_at
         FROM roast_signals ORDER BY published_at DESC LIMIT ? OFFSET ?`
      )
      .bind(roastsLimit, roastsOffset),
    db
      .prepare(
        `SELECT slug, query, topic_tag, verdict_badge, is_public, is_listed, author_user_id, created_at
         FROM research_briefs ORDER BY created_at DESC LIMIT ? OFFSET ?`
      )
      .bind(briefsLimit, briefsOffset),
  ]);

  const agg = ((results[0]?.results?.[0] ?? {}) as Record<string, unknown>);
  const roastRows = (results[1]?.results ?? []) as Array<Record<string, unknown>>;
  const briefRows = (results[2]?.results ?? []) as Array<Record<string, unknown>>;

  return {
    counts: {
      roasts: Number(agg.roasts_total ?? 0),
      publishedRoasts: Number(agg.roasts_pub ?? 0),
      draftRoasts: Number(agg.roasts_draft ?? 0),
      briefs: Number(agg.briefs_listed ?? 0),
      unlistedBriefs: Number(agg.briefs_unlisted ?? 0),
      hiddenBriefs: Number(agg.briefs_hidden ?? 0),
      subscribers: Number(agg.subs_total ?? 0),
      users: Number(agg.users_total ?? 0),
    },
    roasts: roastRows.map((r) => ({
      slug: String(r.slug),
      title: String(r.title),
      status: String(r.status ?? 'published'),
      origin: String(r.origin ?? 'editorial'),
      verdictStamp: String(r.verdict_stamp),
      mediaR2Key: r.media_r2_key ? String(r.media_r2_key) : null,
      publishedAt: String(r.published_at),
    })),
    briefs: briefRows.map((b) => ({
      slug: String(b.slug),
      query: String(b.query),
      topicTag: String(b.topic_tag),
      verdictBadge: String(b.verdict_badge),
      isPublic: Number(b.is_public ?? 1) === 1,
      isListed: Number(b.is_listed ?? 1) === 1,
      authorUserId: b.author_user_id ? String(b.author_user_id) : null,
      createdAt: String(b.created_at),
    })),
  };
}

/**
 * Strips private `authorUserId` and internal operational telemetry fields from public brief DTOs.
 */
export function toPublicBriefDto(brief: ResearchBriefRecord): PublicBriefDto {
  const raw = brief.telemetry ?? {};
  const sanitizedTelemetry: PublicBriefTelemetry = {};
  if (typeof raw.provider === 'string') sanitizedTelemetry.provider = raw.provider;
  if (typeof raw.tier === 'string') sanitizedTelemetry.tier = raw.tier;
  if (typeof raw.fetchedAt === 'string') sanitizedTelemetry.fetchedAt = raw.fetchedAt;
  if (Array.isArray(raw.sources)) sanitizedTelemetry.sources = raw.sources.map(String);
  if (Array.isArray(raw.webCitations)) {
    sanitizedTelemetry.webCitations = raw.webCitations as PublicBriefTelemetry['webCitations'];
  }
  if (Array.isArray(raw.matchedAssets)) {
    sanitizedTelemetry.matchedAssets = raw.matchedAssets as PublicBriefTelemetry['matchedAssets'];
  }
  if (raw.matchedAsset && typeof raw.matchedAsset === 'object') {
    sanitizedTelemetry.matchedAsset = raw.matchedAsset as PublicBriefTelemetry['matchedAsset'];
  }
  if (Array.isArray(raw.matchedProtocols)) {
    sanitizedTelemetry.matchedProtocols =
      raw.matchedProtocols as PublicBriefTelemetry['matchedProtocols'];
  }
  if (typeof raw.matchedChain === 'string') sanitizedTelemetry.matchedChain = raw.matchedChain;
  if (typeof raw.matchedChainTvlUsd === 'number') {
    sanitizedTelemetry.matchedChainTvlUsd = raw.matchedChainTvlUsd;
  }
  if (raw.seeded === true) sanitizedTelemetry.seeded = true;

  const isEditorial = Boolean(raw.seeded) || brief.authorUserId === 'max-block';
  return {
    id: brief.id,
    slug: brief.slug,
    query: brief.query,
    topicTag: brief.topicTag,
    verdictBadge: brief.verdictBadge,
    summaryMd: brief.summaryMd,
    xSentimentScore: brief.xSentimentScore,
    keyRisks: brief.keyRisks,
    telemetry: sanitizedTelemetry,
    isPublic: brief.isPublic,
    isListed: brief.isListed,
    provenance: isEditorial ? 'editorial' : brief.isListed ? 'featured' : 'unlisted',
    createdAt: brief.createdAt,
  };
}

function encodeRoastPromptWithCaption(rawPrompt: string, caption?: string | null): string {
  const cleanCaption = caption?.trim();
  if (!cleanCaption) return rawPrompt;
  const trimmed = rawPrompt.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      return JSON.stringify({ ...parsed, caption: cleanCaption });
    } catch {
      // Fall through to structured envelope
    }
  }
  return JSON.stringify({ prompt: rawPrompt, caption: cleanCaption });
}

function mapRoastRow(row: Record<string, unknown>): RoastSignalRecord {
  let sourceXUrls: string[] = [];
  try {
    sourceXUrls = JSON.parse(String(row.source_x_urls ?? '[]'));
  } catch {
    sourceXUrls = [];
  }
  const cartoonPrompt = String(row.cartoon_prompt ?? '');
  let caption: string | null =
    typeof row.caption === 'string' && row.caption.trim() ? row.caption.trim() : null;
  if (!caption && cartoonPrompt.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(cartoonPrompt) as { caption?: unknown; cartoon_caption?: unknown };
      if (typeof parsed.caption === 'string' && parsed.caption.trim()) caption = parsed.caption.trim();
      else if (typeof parsed.cartoon_caption === 'string' && parsed.cartoon_caption.trim()) {
        caption = parsed.cartoon_caption.trim();
      }
    } catch {
      // Non-JSON prompt
    }
  }
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    kicker: String(row.kicker),
    roastBody: String(row.roast_body),
    verdictStamp: String(row.verdict_stamp),
    xHeatScore: Number(row.x_heat_score ?? 85),
    caption,
    cartoonPrompt,
    mediaR2Key: row.media_r2_key ? String(row.media_r2_key) : null,
    mediaType: String(row.media_type ?? 'image'),
    sourceXUrls,
    status: String(row.status ?? 'published'),
    origin: row.origin ? String(row.origin) : 'editorial',
    publishedAt: String(row.published_at),
  };
}

function mapBriefRow(row: Record<string, unknown>): ResearchBriefRecord {
  let keyRisks: string[] = [];
  let telemetry: Record<string, unknown> = {};
  try {
    keyRisks = JSON.parse(String(row.key_risks_json ?? '[]'));
  } catch {
    keyRisks = [];
  }
  try {
    telemetry = JSON.parse(String(row.telemetry_json ?? '{}'));
  } catch {
    telemetry = {};
  }
  return {
    id: String(row.id),
    slug: String(row.slug),
    query: String(row.query),
    topicTag: String(row.topic_tag),
    verdictBadge: String(row.verdict_badge),
    summaryMd: String(row.summary_md),
    xSentimentScore: Number(row.x_sentiment_score ?? 50),
    keyRisks,
    telemetry,
    isPublic: Number(row.is_public ?? 1) === 1,
    isListed: Number(row.is_listed ?? 1) === 1,
    authorUserId: row.author_user_id ? String(row.author_user_id) : null,
    createdAt: String(row.created_at),
  };
}
