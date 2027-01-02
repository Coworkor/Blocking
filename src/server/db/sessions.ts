import type { AuthUser } from '../types';
import { randomHex, randomId, timingSafeEqual } from '../security/crypto';

export type SessionKind = 'user' | 'admin';

export async function createSession(
  db: D1Database,
  input: { userId: string; kind: SessionKind; ttlSeconds: number }
): Promise<string> {
  const sessionId = `sess_${randomHex(24)}`;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + input.ttlSeconds * 1000).toISOString();

  await db
    .prepare(`INSERT INTO sessions (id, user_id, kind, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(sessionId, input.userId, input.kind, expiresAt, nowIso)
    .run();

  // Opportunistic expired session cleanup
  await db
    .prepare(`DELETE FROM sessions WHERE expires_at <= ?`)
    .bind(nowIso)
    .run()
    .catch(() => undefined);

  return sessionId;
}

export async function deleteSession(db: D1Database | undefined, sessionId: string): Promise<void> {
  if (!db || !sessionId) return;
  await db.prepare(`DELETE FROM sessions WHERE id = ?`).bind(sessionId).run().catch(() => undefined);
}

export async function getUserBySessionId(
  db: D1Database | undefined,
  sessionId: string
): Promise<AuthUser | null> {
  if (!db || !sessionId) return null;
  const now = new Date().toISOString();
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.x_handle, u.display_name, u.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.kind = 'user' AND s.expires_at > ?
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

export async function isValidAdminSession(
  db: D1Database | undefined,
  sessionId: string
): Promise<boolean> {
  if (!db || !sessionId) return false;
  const now = new Date().toISOString();
  const row = await db
    .prepare(
      `SELECT id FROM sessions
       WHERE id = ? AND kind = 'admin' AND expires_at > ?
       LIMIT 1`
    )
    .bind(sessionId, now)
    .first<{ id: string }>();
  return Boolean(row?.id);
}

export async function getOrCreateUserByEmail(
  db: D1Database,
  email: string
): Promise<{ user: AuthUser; created: boolean }> {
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
      created: false,
      user: {
        id: String(existing.id),
        email: existing.email ? String(existing.email) : null,
        xHandle: existing.x_handle ? String(existing.x_handle) : null,
        displayName: existing.display_name ? String(existing.display_name) : null,
        role: String(existing.role ?? 'user'),
      },
    };
  }

  const id = randomId('usr');
  const displayName = clean.split('@')[0];
  const inserted = await db
    .prepare(
      `INSERT INTO users (id, email, display_name, newsletter_opt_in, role, created_at)
       VALUES (?, ?, ?, 1, 'user', ?)
       ON CONFLICT(email) DO NOTHING
       RETURNING id, email, x_handle, display_name, role`
    )
    .bind(id, clean, displayName, now)
    .first<Record<string, unknown>>();

  if (inserted) {
    return {
      created: true,
      user: {
        id: String(inserted.id),
        email: inserted.email ? String(inserted.email) : null,
        xHandle: inserted.x_handle ? String(inserted.x_handle) : null,
        displayName: inserted.display_name ? String(inserted.display_name) : null,
        role: String(inserted.role ?? 'user'),
      },
    };
  }

  const raceWinner = await db
    .prepare(`SELECT id, email, x_handle, display_name, role FROM users WHERE email = ? LIMIT 1`)
    .bind(clean)
    .first<Record<string, unknown>>();
  if (!raceWinner) {
    throw new Error('Failed to create or load user by email');
  }

  return {
    created: false,
    user: {
      id: String(raceWinner.id),
      email: raceWinner.email ? String(raceWinner.email) : null,
      xHandle: raceWinner.x_handle ? String(raceWinner.x_handle) : null,
      displayName: raceWinner.display_name ? String(raceWinner.display_name) : null,
      role: String(raceWinner.role ?? 'user'),
    },
  };
}

export interface EmailOtpSnapshot {
  sentAt: string;
  windowCount: number;
  windowStartedAt: string;
  codeHmac: string;
  attempts: number;
  expiresAt: string;
}

export async function requestEmailOtp(
  db: D1Database,
  input: {
    emailHash: string;
    codeHmac: string;
    cooldownSeconds?: number;
    maxPerHour?: number;
    ttlSeconds?: number;
  }
): Promise<
  | { ok: true; previous: EmailOtpSnapshot | null }
  | { ok: false; code: 'OTP_COOLDOWN' | 'OTP_RATE_LIMITED'; retryAfter: number }
> {
  const cooldownMs = (input.cooldownSeconds ?? 60) * 1000;
  const maxPerHour = input.maxPerHour ?? 3;
  const ttlMs = (input.ttlSeconds ?? 600) * 1000;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + ttlMs).toISOString();

  const existing = await db
    .prepare(
      `SELECT code_hmac, attempts, expires_at, sent_at, window_count, window_started_at FROM auth_otps WHERE email_hash = ? LIMIT 1`
    )
    .bind(input.emailHash)
    .first<{
      code_hmac?: string;
      attempts?: number;
      expires_at?: string;
      sent_at: string;
      window_count: number;
      window_started_at: string;
    }>();

  const previous: EmailOtpSnapshot | null = existing
    ? {
        codeHmac: String(existing.code_hmac ?? ''),
        attempts: Number(existing.attempts ?? 0),
        expiresAt: String(existing.expires_at ?? nowIso),
        sentAt: existing.sent_at,
        windowCount: Number(existing.window_count ?? 1),
        windowStartedAt: existing.window_started_at,
      }
    : null;

  const computeLimitError = (row: {
    sent_at: string;
    window_count: number;
    window_started_at: string;
  }): { ok: false; code: 'OTP_COOLDOWN' | 'OTP_RATE_LIMITED'; retryAfter: number } | null => {
    const sentMs = Date.parse(row.sent_at);
    if (Number.isFinite(sentMs) && nowMs - sentMs < cooldownMs) {
      const retryAfter = Math.max(1, Math.ceil((cooldownMs - (nowMs - sentMs)) / 1000));
      return { ok: false, code: 'OTP_COOLDOWN', retryAfter };
    }
    const winStartMs = Date.parse(row.window_started_at);
    if (Number.isFinite(winStartMs) && nowMs - winStartMs < 3600 * 1000) {
      if (Number(row.window_count ?? 0) >= maxPerHour) {
        const retryAfter = Math.max(60, Math.ceil((3600 * 1000 - (nowMs - winStartMs)) / 1000));
        return { ok: false, code: 'OTP_RATE_LIMITED', retryAfter };
      }
    }
    return null;
  };

  if (existing) {
    const limitErr = computeLimitError(existing);
    if (limitErr) return limitErr;
  }

  const cooldownCutoffIso = new Date(nowMs - cooldownMs).toISOString();
  const windowCutoffIso = new Date(nowMs - 3600 * 1000).toISOString();

  const updated = await db
    .prepare(
      `INSERT INTO auth_otps (email_hash, code_hmac, attempts, expires_at, sent_at, window_count, window_started_at)
       VALUES (?, ?, 0, ?, ?, 1, ?)
       ON CONFLICT(email_hash) DO UPDATE SET
         code_hmac = excluded.code_hmac,
         attempts = 0,
         expires_at = excluded.expires_at,
         sent_at = excluded.sent_at,
         window_count = CASE
           WHEN auth_otps.window_started_at <= ? THEN 1
           ELSE auth_otps.window_count + 1
         END,
         window_started_at = CASE
           WHEN auth_otps.window_started_at <= ? THEN excluded.window_started_at
           ELSE auth_otps.window_started_at
         END
       WHERE auth_otps.sent_at <= ?
         AND (auth_otps.window_started_at <= ? OR auth_otps.window_count < ?)
       RETURNING email_hash`
    )
    .bind(
      input.emailHash,
      input.codeHmac,
      expiresAtIso,
      nowIso,
      nowIso,
      windowCutoffIso,
      windowCutoffIso,
      cooldownCutoffIso,
      windowCutoffIso,
      maxPerHour
    )
    .first<{ email_hash: string }>();

  if (!updated?.email_hash) {
    const latest = await db
      .prepare(`SELECT sent_at, window_count, window_started_at FROM auth_otps WHERE email_hash = ? LIMIT 1`)
      .bind(input.emailHash)
      .first<{ sent_at: string; window_count: number; window_started_at: string }>();
    if (latest) {
      const limitErr = computeLimitError(latest);
      if (limitErr) return limitErr;
    }
    return { ok: false, code: 'OTP_COOLDOWN', retryAfter: Math.ceil(cooldownMs / 1000) };
  }

  return { ok: true, previous };
}

export async function rollbackEmailOtp(
  db: D1Database,
  emailHash: string,
  previous: EmailOtpSnapshot | null
): Promise<void> {
  if (!previous) {
    await db.prepare(`DELETE FROM auth_otps WHERE email_hash = ?`).bind(emailHash).run().catch(() => undefined);
    return;
  }
  await db
    .prepare(
      `INSERT INTO auth_otps (email_hash, code_hmac, attempts, expires_at, sent_at, window_count, window_started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(email_hash) DO UPDATE SET
         code_hmac = excluded.code_hmac,
         attempts = excluded.attempts,
         expires_at = excluded.expires_at,
         sent_at = excluded.sent_at,
         window_count = excluded.window_count,
         window_started_at = excluded.window_started_at`
    )
    .bind(
      emailHash,
      previous.codeHmac,
      previous.attempts,
      previous.expiresAt,
      previous.sentAt,
      previous.windowCount,
      previous.windowStartedAt
    )
    .run()
    .catch(() => undefined);
}

/**
 * Atomically burns one OTP attempt before comparing HMAC digests.
 * Deletes the OTP record immediately upon successful verification.
 */
export async function verifyEmailOtp(
  db: D1Database,
  input: {
    emailHash: string;
    expectedCodeHmac: string;
    maxAttempts?: number;
  }
): Promise<{ ok: boolean; remainingAttempts?: number }> {
  const maxAttempts = input.maxAttempts ?? 5;
  const nowIso = new Date().toISOString();

  const row = await db
    .prepare(
      `UPDATE auth_otps
       SET attempts = attempts + 1
       WHERE email_hash = ? AND attempts < ? AND expires_at > ?
       RETURNING code_hmac, attempts`
    )
    .bind(input.emailHash, maxAttempts, nowIso)
    .first<{ code_hmac: string; attempts: number }>();

  if (!row?.code_hmac) {
    return { ok: false, remainingAttempts: 0 };
  }

  const matched = await timingSafeEqual(row.code_hmac, input.expectedCodeHmac);
  if (!matched) {
    return { ok: false, remainingAttempts: Math.max(0, maxAttempts - Number(row.attempts ?? maxAttempts)) };
  }

  const consumed = await db
    .prepare(`DELETE FROM auth_otps WHERE email_hash = ? AND code_hmac = ? RETURNING email_hash`)
    .bind(input.emailHash, row.code_hmac)
    .first<{ email_hash: string }>();
  if (!consumed?.email_hash) {
    return { ok: false, remainingAttempts: 0 };
  }
  return { ok: true };
}
