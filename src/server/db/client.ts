import type { AppBindings, AuthUser, ResearchBriefRecord, RoastSignalRecord } from '../types';
import { randomId, sha256Hex, slugify } from '../security/crypto';

export async function listRoastSignals(db: D1Database, limit = 20, includeDrafts = false): Promise<RoastSignalRecord[]> {
  const safeLimit = Number.isFinite(limit) ? Math.min(50, Math.max(1, Math.floor(limit))) : 20;
  const sql = includeDrafts
    ? `SELECT * FROM roast_signals ORDER BY published_at DESC LIMIT ?`
    : `SELECT * FROM roast_signals WHERE status = 'published' ORDER BY published_at DESC LIMIT ?`;
  const res = await db.prepare(sql).bind(safeLimit).all<Record<string, unknown>>();
  return (res.results ?? []).map(mapRoastRow);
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
    publishedAt?: string;
  }
): Promise<RoastSignalRecord> {
  const id = input.id ?? randomId('roast');
  const publishedAt = input.publishedAt ?? new Date().toISOString();
  const storedPrompt = encodeRoastPromptWithCaption(input.cartoonPrompt, input.caption);
  await db
    .prepare(
      `INSERT INTO roast_signals (id, slug, title, kicker, roast_body, verdict_stamp, x_heat_score, caption, cartoon_prompt, media_r2_key, media_type, source_x_urls, status, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
         published_at = excluded.published_at`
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
      publishedAt
    )
    .run();

  const saved = await getRoastBySlug(db, input.slug, true);
  if (!saved) throw new Error('Failed to persist roast signal');
  return saved;
}

export async function listPublicBriefs(
  db: D1Database,
  limit = 24,
  editorialOnly = false
): Promise<ResearchBriefRecord[]> {
  const safeLimit = Number.isFinite(limit) ? Math.min(50, Math.max(1, Math.floor(limit))) : 24;
  const sql = editorialOnly
    ? `SELECT * FROM research_briefs WHERE is_public = 1 AND author_user_id = 'max-block' ORDER BY created_at DESC LIMIT ?`
    : `SELECT * FROM research_briefs WHERE is_public = 1 ORDER BY created_at DESC LIMIT ?`;
  const res = await db.prepare(sql).bind(safeLimit).all<Record<string, unknown>>();
  return (res.results ?? []).map(mapBriefRow);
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

export async function findRecentBriefByQuery(db: D1Database, query: string, ttlHours = 6): Promise<ResearchBriefRecord | null> {
  const normalizedSlug = slugify(query);
  const cutoff = new Date(Date.now() - ttlHours * 3600 * 1000).toISOString();
  const row = await db
    .prepare(
      `SELECT * FROM research_briefs
       WHERE is_public = 1 AND (slug = ? OR lower(query) = lower(?)) AND created_at >= ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .bind(normalizedSlug, query.trim(), cutoff)
    .first<Record<string, unknown>>();
  return row ? mapBriefRow(row) : null;
}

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
    authorUserId?: string | null;
  }
): Promise<ResearchBriefRecord> {
  const baseSlug = slugify(input.slug ?? input.query);
  const existing = await getBriefBySlug(db, baseSlug, true);
  const finalSlug = existing ? `${baseSlug}-${randomId().slice(0, 5)}` : baseSlug;
  const id = randomId('brief');
  const createdAt = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO research_briefs (id, slug, query, topic_tag, verdict_badge, summary_md, x_sentiment_score, key_risks_json, telemetry_json, is_public, author_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      finalSlug,
      input.query.trim(),
      input.topicTag,
      input.verdictBadge,
      input.summaryMd,
      Math.max(0, Math.min(100, Math.round(input.xSentimentScore))),
      JSON.stringify(input.keyRisks),
      JSON.stringify(input.telemetry),
      input.isPublic === false ? 0 : 1,
      input.authorUserId ?? null,
      createdAt
    )
    .run();

  const saved = await getBriefBySlug(db, finalSlug, true);
  if (!saved) throw new Error('Failed to save research brief');
  return saved;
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

export async function getOrCreateUserByEmail(db: D1Database, email: string): Promise<AuthUser> {
  const clean = email.trim().toLowerCase();
  const existing = await db
    .prepare(`SELECT id, email, x_handle, display_name, role FROM users WHERE email = ? LIMIT 1`)
    .bind(clean)
    .first<Record<string, unknown>>();

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO subscribers (id, email, source, created_at) VALUES (?, ?, 'island_unlock', ?)
       ON CONFLICT(email) DO NOTHING`
    )
    .bind(randomId('sub'), clean, now)
    .run();

  if (existing) {
    return {
      id: String(existing.id),
      email: existing.email ? String(existing.email) : null,
      xHandle: existing.x_handle ? String(existing.x_handle) : null,
      displayName: existing.display_name ? String(existing.display_name) : null,
      role: String(existing.role ?? 'user'),
    };
  }

  const id = randomId('usr');
  const displayName = clean.split('@')[0];
  await db
    .prepare(
      `INSERT INTO users (id, email, display_name, newsletter_opt_in, role, created_at) VALUES (?, ?, ?, 1, 'user', ?)`
    )
    .bind(id, clean, displayName, now)
    .run();

  return { id, email: clean, xHandle: null, displayName, role: 'user' };
}

export async function getOrCreateUserByXHandle(db: D1Database, rawHandle: string): Promise<AuthUser> {
  const clean = rawHandle.trim().replace(/^@+/, '').toLowerCase();
  const existing = await db
    .prepare(`SELECT id, email, x_handle, display_name, role FROM users WHERE x_handle = ? LIMIT 1`)
    .bind(clean)
    .first<Record<string, unknown>>();

  if (existing) {
    return {
      id: String(existing.id),
      email: rowVal(existing.email),
      xHandle: rowVal(existing.x_handle),
      displayName: rowVal(existing.display_name),
      role: String(existing.role ?? 'user'),
    };
  }

  const id = randomId('usr');
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO users (id, x_handle, display_name, newsletter_opt_in, role, created_at) VALUES (?, ?, ?, 1, 'user', ?)`
    )
    .bind(id, clean, `@${clean}`, now)
    .run();

  return { id, email: null, xHandle: clean, displayName: `@${clean}`, role: 'user' };
}

function rowVal(v: unknown): string | null {
  return v ? String(v) : null;
}

export async function createUserSession(env: AppBindings, user: AuthUser): Promise<string> {
  const sessionId = randomId('sess') + randomId();
  const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  const createdAt = new Date().toISOString();

  await env.DB.prepare(`INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`)
    .bind(sessionId, user.id, expiresAt, createdAt)
    .run();

  if (env.SESSION) {
    await env.SESSION.put(`sess:${sessionId}`, JSON.stringify(user), { expirationTtl: 30 * 24 * 3600 });
  }
  return sessionId;
}

export async function deleteUserSession(env: AppBindings, sessionId: string): Promise<void> {
  if (!sessionId) return;
  if (env.SESSION) {
    await env.SESSION.delete(`sess:${sessionId}`).catch(() => undefined);
  }
  if (env.DB) {
    await env.DB.prepare(`DELETE FROM sessions WHERE id = ?`).bind(sessionId).run().catch(() => undefined);
  }
}

export async function getUserBySessionId(env: AppBindings, sessionId: string): Promise<AuthUser | null> {
  if (!sessionId) return null;
  if (env.SESSION) {
    const cached = await env.SESSION.get(`sess:${sessionId}`, 'json');
    if (cached && typeof cached === 'object' && 'id' in cached) {
      return cached as AuthUser;
    }
  }
  const now = new Date().toISOString();
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.x_handle, u.display_name, u.role
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ?
     LIMIT 1`
  )
    .bind(sessionId, now)
    .first<Record<string, unknown>>();

  if (!row) return null;
  return {
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    xHandle: row.x_handle ? String(row.x_handle) : null,
    displayName: row.display_name ? String(row.display_name) : null,
    role: String(row.role ?? 'user'),
  };
}

export async function getTodayQuota(
  db: D1Database,
  identifierRaw: string
): Promise<{ companionUsed: number; researchUsed: number; identifierHash: string }> {
  const dateUtc = new Date().toISOString().slice(0, 10);
  const identifierHash = await sha256Hex(identifierRaw);
  const id = `${identifierHash}:${dateUtc}`;
  const row = await db
    .prepare(`SELECT companion_count, research_count FROM usage_quotas WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<{ companion_count: number; research_count: number }>();

  return {
    companionUsed: Number(row?.companion_count ?? 0),
    researchUsed: Number(row?.research_count ?? 0),
    identifierHash,
  };
}

export async function consumeQuotaAtomic(
  db: D1Database,
  identifierHash: string,
  field: 'companion' | 'research',
  limit: number
): Promise<{ allowed: boolean; used: number }> {
  const dateUtc = new Date().toISOString().slice(0, 10);
  const id = `${identifierHash}:${dateUtc}`;
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO usage_quotas (id, identifier, date_utc, companion_count, research_count, updated_at)
       VALUES (?, ?, ?, 0, 0, ?)
       ON CONFLICT(id) DO NOTHING`
    )
    .bind(id, identifierHash, dateUtc, now)
    .run();

  const col = field === 'companion' ? 'companion_count' : 'research_count';
  const upd = await db
    .prepare(
      `UPDATE usage_quotas
       SET ${col} = ${col} + 1, updated_at = ?
       WHERE id = ? AND ${col} < ?`
    )
    .bind(now, id, limit)
    .run();

  const row = await db
    .prepare(`SELECT companion_count, research_count FROM usage_quotas WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<{ companion_count: number; research_count: number }>();

  const used = Number(field === 'companion' ? row?.companion_count ?? 0 : row?.research_count ?? 0);
  return {
    allowed: (upd.meta?.changes ?? 0) > 0,
    used,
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
  let caption: string | null = typeof row.caption === 'string' && row.caption.trim() ? row.caption.trim() : null;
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
    authorUserId: row.author_user_id ? String(row.author_user_id) : null,
    createdAt: String(row.created_at),
  };
}
