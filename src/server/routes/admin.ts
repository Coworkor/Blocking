import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  AllTiersFailedError,
  generateCartoonImageToR2,
  generateRoastDraft,
  getAdminRoutingTelemetry,
} from '../ai/orchestrator';
import {
  getAdminStatsSummary,
  getRoastBySlug,
  listRoastSignals,
  setBriefModerationState,
  upsertRoastSignal,
} from '../db/content';
import { createSession, deleteSession } from '../db/sessions';
import {
  ADMIN_COOKIE,
  checkBurstRateLimit,
  cookieSecureFlag,
  credentialedCors,
  escapeHtml,
  getNormalizedClientIp,
  requireAdmin,
  setNoStore,
  type AppEnv,
} from '../middleware';
import { timingSafeEqual } from '../security/crypto';

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use('/admin/*', credentialedCors);

adminRoutes.post('/admin/login', async (c) => {
  setNoStore(c);
  const ipBucket = getNormalizedClientIp(c);
  if (!(await checkBurstRateLimit(c, 'admin_login', ipBucket))) {
    c.header('Retry-After', '60');
    return c.json(
      { ok: false, code: 'RATE_LIMITED', error: 'Too many login attempts. Wait a minute.', retryAfter: 60 },
      429
    );
  }

  const body = (await c.req.json().catch(() => null)) as { token?: string } | null;
  if (
    !body?.token ||
    !c.env?.ADMIN_ACCESS_TOKEN ||
    !(await timingSafeEqual(body.token, c.env.ADMIN_ACCESS_TOKEN))
  ) {
    return c.json({ ok: false, code: 'UNAUTHORIZED', error: 'Invalid admin token' }, 401);
  }
  if (!c.env.DB) {
    return c.json({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'Database unavailable' }, 503);
  }

  const sessionId = await createSession(c.env.DB, {
    userId: 'admin',
    kind: 'admin',
    ttlSeconds: 7 * 24 * 3600,
  });
  setCookie(c, ADMIN_COOKIE, sessionId, {
    httpOnly: true,
    secure: cookieSecureFlag(c),
    sameSite: 'Strict',
    path: '/',
    maxAge: 7 * 24 * 3600,
  });
  return c.json({ ok: true });
});

adminRoutes.post('/admin/logout', async (c) => {
  setNoStore(c);
  const cookie = getCookie(c, ADMIN_COOKIE);
  if (cookie && c.env?.DB) {
    await deleteSession(c.env.DB, cookie);
  }
  deleteCookie(c, ADMIN_COOKIE, { path: '/', secure: cookieSecureFlag(c) });
  return c.json({ ok: true });
});

adminRoutes.get('/admin/stats', requireAdmin, async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'DB unavailable' }, 503);

  const roastsLimit = Number(c.req.query('roastsLimit') ?? 30);
  const roastsOffset = Number(c.req.query('roastsOffset') ?? 0);
  const briefsLimit = Number(c.req.query('briefsLimit') ?? 30);
  const briefsOffset = Number(c.req.query('briefsOffset') ?? 0);

  const [summary, providers] = await Promise.all([
    getAdminStatsSummary(c.env.DB, { roastsLimit, roastsOffset, briefsLimit, briefsOffset }),
    getAdminRoutingTelemetry(c.env),
  ]);

  return c.json({
    ok: true,
    counts: summary.counts,
    pagination: {
      roastsLimit: Number.isFinite(roastsLimit) ? Math.min(100, Math.max(1, Math.floor(roastsLimit))) : 30,
      roastsOffset: Number.isFinite(roastsOffset) ? Math.max(0, Math.floor(roastsOffset)) : 0,
      briefsLimit: Number.isFinite(briefsLimit) ? Math.min(100, Math.max(1, Math.floor(briefsLimit))) : 30,
      briefsOffset: Number.isFinite(briefsOffset) ? Math.max(0, Math.floor(briefsOffset)) : 0,
    },
    providers,
    roasts: summary.roasts,
    briefs: summary.briefs,
  });
});

adminRoutes.post('/admin/brief/moderate', requireAdmin, async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'DB unavailable' }, 503);

  const body = (await c.req.json().catch(() => null)) as {
    slug?: string;
    state?: 'featured' | 'unlisted' | 'hidden';
  } | null;

  if (!body?.slug || !body?.state || !['featured', 'unlisted', 'hidden'].includes(body.state)) {
    return c.json(
      { ok: false, code: 'INVALID_INPUT', error: 'Valid slug and state (featured|unlisted|hidden) required' },
      400
    );
  }

  const updated = await setBriefModerationState(c.env.DB, body.slug.trim(), body.state);
  if (!updated) return c.json({ ok: false, code: 'NOT_FOUND', error: 'Brief not found' }, 404);
  return c.json({ ok: true, brief: updated });
});

adminRoutes.post('/admin/roast/generate', requireAdmin, async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'DB unavailable' }, 503);

  const body = (await c.req.json().catch(() => null)) as {
    topic?: string;
    generateImage?: boolean;
    publishImmediately?: boolean;
  } | null;
  if (!body?.topic || body.topic.trim().length < 4) {
    return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Provide a roast topic (min 4 chars).' }, 400);
  }

  let draft: Awaited<ReturnType<typeof generateRoastDraft>>;
  try {
    draft = await generateRoastDraft(c.env, body.topic.trim());
  } catch (err) {
    const status = err instanceof AllTiersFailedError ? 503 : 502;
    return c.json(
      {
        ok: false,
        code: 'UPSTREAM_UNAVAILABLE',
        error: err instanceof Error ? err.message : 'Roast generation failed across all AI tiers.',
      },
      status
    );
  }

  let mediaR2Key: string | null = null;
  let imageProvider = 'skipped';
  if (body.generateImage !== false) {
    const img = await generateCartoonImageToR2(c.env, draft.slug, draft.cartoonPrompt);
    if (img) {
      mediaR2Key = img.r2Key;
      imageProvider = img.provider;
    }
  }

  const saved = await upsertRoastSignal(c.env.DB, {
    slug: draft.slug,
    title: draft.title,
    kicker: draft.kicker,
    roastBody: draft.roastBody,
    verdictStamp: draft.verdictStamp,
    xHeatScore: draft.xHeatScore,
    caption: draft.caption,
    cartoonPrompt: draft.cartoonPrompt,
    mediaR2Key,
    status: body.publishImmediately ? 'published' : 'draft',
    origin: 'admin',
  });

  return c.json({ ok: true, roast: saved, textProvider: draft.provider, imageProvider });
});

adminRoutes.post('/admin/roast/publish', requireAdmin, async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'DB unavailable' }, 503);

  const body = (await c.req.json().catch(() => null)) as {
    slug?: string;
    broadcastTelegram?: boolean;
  } | null;
  const slug = body?.slug?.trim();
  if (!slug) return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Missing slug' }, 400);

  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE roast_signals SET status = 'published', published_at = ? WHERE slug = ?`)
    .bind(now, slug)
    .run();

  const roast = await getRoastBySlug(c.env.DB, slug, true);
  if (!roast) return c.json({ ok: false, code: 'NOT_FOUND', error: 'Roast not found' }, 404);

  let telegramSent = false;
  let telegramError: string | undefined;
  if (body?.broadcastTelegram && c.env.TELEGRAM_BOT_TOKEN && c.env.TELEGRAM_CHAT_ID) {
    const msg = `🔥 <b>${escapeHtml(roast.title)}</b>\n\n[${escapeHtml(roast.verdictStamp)}]\n\n${escapeHtml(roast.roastBody.slice(0, 320))}...\n\nRead full roast: https://blocking.net/signals/${roast.slug}`;
    const tgRes = await fetch(`https://api.telegram.org/bot${c.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: c.env.TELEGRAM_CHAT_ID, text: msg, parse_mode: 'HTML' }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    telegramSent = Boolean(tgRes?.ok);
    if (!telegramSent) {
      telegramError = `Telegram HTTP ${tgRes?.status ?? 'timeout'}`;
    }
  }

  return c.json({ ok: true, roast, telegramSent, ...(telegramError ? { telegramError } : {}) });
});

adminRoutes.post('/admin/seed-cartoons', requireAdmin, async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'DB unavailable' }, 503);

  const body = (await c.req.json().catch(() => ({}))) as { slug?: string; limit?: number; force?: boolean };
  const rawLim = Number(body?.limit ?? 2);
  const limit = Number.isFinite(rawLim) ? Math.min(4, Math.max(1, Math.floor(rawLim))) : 2;
  const slugTarget = body?.slug?.trim();
  const targets = slugTarget
    ? [await getRoastBySlug(c.env.DB, slugTarget, true)].filter(
        (r): r is NonNullable<typeof r> => r !== null
      )
    : (await listRoastSignals(c.env.DB, 200, true))
        .filter((r) => body?.force || !r.mediaR2Key)
        .slice(0, limit);

  const generated: Array<{ slug: string; mediaR2Key: string | null; provider: string }> = [];
  for (const r of targets) {
    const img = await generateCartoonImageToR2(c.env, r.slug, r.cartoonPrompt);
    if (img) {
      await c.env.DB.prepare(`UPDATE roast_signals SET media_r2_key = ? WHERE id = ?`)
        .bind(img.r2Key, r.id)
        .run();
      generated.push({ slug: r.slug, mediaR2Key: img.r2Key, provider: img.provider });
    } else {
      generated.push({ slug: r.slug, mediaR2Key: null, provider: 'none' });
    }
  }

  return c.json({ ok: true, generated });
});
