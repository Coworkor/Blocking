import { sha256Hex } from '../security/crypto';

export type QuotaCounterField = 'companion' | 'research' | 'tier1';

function quotaColumn(field: QuotaCounterField): 'companion_count' | 'research_count' | 'tier1_count' {
  if (field === 'companion') return 'companion_count';
  if (field === 'research') return 'research_count';
  return 'tier1_count';
}

export function currentUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function secondsUntilUtcMidnight(nowMs = Date.now()): number {
  const now = new Date(nowMs);
  const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  return Math.max(60, Math.ceil((nextMidnight - nowMs) / 1000));
}

export async function getTodayQuota(
  db: D1Database,
  identifierRaw: string,
  dateUtc = currentUtcDate()
): Promise<{
  companionUsed: number;
  researchUsed: number;
  tier1Used: number;
  refundsUsed: number;
  identifierHash: string;
  dateUtc: string;
}> {
  const identifierHash = await sha256Hex(identifierRaw);
  const id = `${identifierHash}:${dateUtc}`;
  const row = await db
    .prepare(
      `SELECT companion_count, research_count, tier1_count, refund_count
       FROM usage_quotas WHERE id = ? LIMIT 1`
    )
    .bind(id)
    .first<{
      companion_count: number;
      research_count: number;
      tier1_count?: number;
      refund_count?: number;
    }>();

  return {
    companionUsed: Number(row?.companion_count ?? 0),
    researchUsed: Number(row?.research_count ?? 0),
    tier1Used: Number(row?.tier1_count ?? 0),
    refundsUsed: Number(row?.refund_count ?? 0),
    identifierHash,
    dateUtc,
  };
}

/**
 * Single-round-trip atomic quota reservation using SQLite `INSERT ... ON CONFLICT DO UPDATE ... WHERE ... RETURNING`.
 * Captures `dateUtc` at reservation time so refunds across UTC midnight target the exact row.
 */
export async function consumeQuotaAtomic(
  db: D1Database,
  identifierOrHash: string,
  field: QuotaCounterField,
  limit: number,
  opts?: { isHashed?: boolean; dateUtc?: string; weight?: number }
): Promise<{
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  identifierHash: string;
  dateUtc: string;
}> {
  const dateUtc = opts?.dateUtc ?? currentUtcDate();
  const weight = Math.max(1, Math.floor(opts?.weight ?? 1));
  const identifierHash = opts?.isHashed ? identifierOrHash : await sha256Hex(identifierOrHash);
  const id = `${identifierHash}:${dateUtc}`;
  const now = new Date().toISOString();
  const col = quotaColumn(field);

  if (limit <= 0 || weight > limit) {
    return { allowed: false, used: 0, limit, remaining: 0, identifierHash, dateUtc };
  }

  const row = await db
    .prepare(
      `INSERT INTO usage_quotas (id, identifier, date_utc, companion_count, research_count, tier1_count, refund_count, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT(id) DO UPDATE
         SET ${col} = usage_quotas.${col} + excluded.${col},
             updated_at = excluded.updated_at
         WHERE usage_quotas.${col} + excluded.${col} <= ?
       RETURNING ${col} AS used`
    )
    .bind(
      id,
      identifierHash,
      dateUtc,
      field === 'companion' ? weight : 0,
      field === 'research' ? weight : 0,
      field === 'tier1' ? weight : 0,
      now,
      limit
    )
    .first<{ used: number }>();

  if (row) {
    const used = Number(row.used ?? weight);
    return {
      allowed: true,
      used,
      limit,
      remaining: Math.max(0, limit - used),
      identifierHash,
      dateUtc,
    };
  }

  const existing = await db
    .prepare(`SELECT ${col} AS used FROM usage_quotas WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<{ used: number }>();
  const used = Number(existing?.used ?? limit);
  return {
    allowed: false,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    identifierHash,
    dateUtc,
  };
}

/**
 * Bounded atomic refund tied strictly to the reservation's captured `dateUtc`.
 */
export async function refundQuotaBoundedAtomic(
  db: D1Database,
  identifierHash: string,
  field: 'companion' | 'research',
  maxDailyRefunds = 5,
  dateUtc = currentUtcDate()
): Promise<{ refunded: boolean; refundCount: number; remaining?: number }> {
  const id = `${identifierHash}:${dateUtc}`;
  const now = new Date().toISOString();
  const col = quotaColumn(field);

  const row = await db
    .prepare(
      `UPDATE usage_quotas
       SET ${col} = CASE WHEN ${col} > 0 THEN ${col} - 1 ELSE 0 END,
           refund_count = refund_count + 1,
           updated_at = ?
       WHERE id = ? AND ${col} > 0 AND refund_count < ?
       RETURNING refund_count, ${col} AS used`
    )
    .bind(now, id, maxDailyRefunds)
    .first<{ refund_count: number; used: number }>();

  if (row) {
    return {
      refunded: true,
      refundCount: Number(row.refund_count ?? 0),
    };
  }

  const existing = await db
    .prepare(`SELECT refund_count FROM usage_quotas WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<{ refund_count?: number }>();

  return {
    refunded: false,
    refundCount: Number(existing?.refund_count ?? 0),
  };
}

/**
 * Fail-CLOSED cost-weighted global Tier 1 budget reservation.
 * Any D1 fault logs structured JSON and denies Tier 1 so traffic safely degrades to Tier 2 Workers AI.
 */
export async function consumeGlobalTier1Budget(
  db: D1Database | undefined,
  dailyLimit: number,
  weight = 1,
  dateUtc = currentUtcDate()
): Promise<{
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  tripped: boolean;
  dateUtc: string;
  weight: number;
  degraded?: boolean;
}> {
  const safeWeight = Math.max(1, Math.floor(weight));
  if (!db || dailyLimit <= 0) {
    return {
      allowed: false,
      used: 0,
      limit: Math.max(0, dailyLimit),
      remaining: 0,
      tripped: true,
      dateUtc,
      weight: safeWeight,
      degraded: !db,
    };
  }
  try {
    const hash = await sha256Hex('global:tier1');
    const res = await consumeQuotaAtomic(db, hash, 'tier1', dailyLimit, {
      isHashed: true,
      dateUtc,
      weight: safeWeight,
    });
    return {
      allowed: res.allowed,
      used: res.used,
      limit: dailyLimit,
      remaining: res.remaining,
      tripped: !res.allowed || res.used >= dailyLimit,
      dateUtc: res.dateUtc,
      weight: safeWeight,
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'tier1_breaker_d1_error',
        mode: 'fail_closed',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return {
      allowed: false,
      used: dailyLimit,
      limit: dailyLimit,
      remaining: 0,
      tripped: true,
      dateUtc,
      weight: safeWeight,
      degraded: true,
    };
  }
}

/**
 * Atomic rollback of a Tier 1 cost reservation when ALL Tier 1 candidates fail pre-billing.
 */
export async function refundGlobalTier1Budget(
  db: D1Database | undefined,
  dateUtc: string,
  weight: number
): Promise<void> {
  if (!db || weight <= 0) return;
  try {
    const hash = await sha256Hex('global:tier1');
    const id = `${hash}:${dateUtc}`;
    const now = new Date().toISOString();
    await db
      .prepare(
        `UPDATE usage_quotas
         SET tier1_count = CASE WHEN tier1_count >= ? THEN tier1_count - ? ELSE 0 END,
             updated_at = ?
         WHERE id = ?`
      )
      .bind(weight, weight, now, id)
      .run();
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'tier1_breaker_refund_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

/**
 * Fail-CLOSED global Tier 1 status check.
 */
export async function getGlobalTier1Status(
  db: D1Database | undefined,
  dailyLimit: number
): Promise<{ used: number; limit: number; remaining: number; tripped: boolean; degraded?: boolean }> {
  if (!db) {
    return { used: 0, limit: dailyLimit, remaining: 0, tripped: true, degraded: true };
  }
  try {
    const q = await getTodayQuota(db, 'global:tier1');
    const remaining = Math.max(0, dailyLimit - q.tier1Used);
    return {
      used: q.tier1Used,
      limit: dailyLimit,
      remaining,
      tripped: q.tier1Used >= dailyLimit,
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'tier1_status_d1_error',
        mode: 'fail_closed',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return { used: dailyLimit, limit: dailyLimit, remaining: 0, tripped: true, degraded: true };
  }
}
