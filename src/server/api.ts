import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { cors } from 'hono/cors';
import { z } from 'zod';
import type { AppBindings, AuthUser } from './types';
import { GLOSSARY_TERMS, getGlossaryTerm, searchGlossaryTerms } from '../data/glossary';
import { LEARN_CATALOG, REPORT_CATALOG } from '../data/catalog';
import {
  consumeQuotaAtomic,
  createUserSession,
  deleteUserSession,
  findRecentBriefByQuery,
  getBriefBySlug,
  getOrCreateUserByEmail,
  getOrCreateUserByXHandle,
  getRoastBySlug,
  getTodayQuota,
  getUserBySessionId,
  listPublicBriefs,
  listRoastSignals,
  recordSubscriber,
  saveResearchBrief,
  upsertRoastSignal,
} from './db/client';
import {
  generateCartoonImageToR2,
  generateRoastDraft,
  getActiveProviders,
  runDeepResearch,
  streamCompanionResponse,
} from './ai/orchestrator';
import {
  randomId,
  signToken,
  timingSafeEqual,
  verifySignedToken,
  verifyTurnstileToken,
} from './security/crypto';

const ANON_COMPANION_DAILY_LIMIT = 3;
const USER_COMPANION_DAILY_LIMIT = 60;
const USER_RESEARCH_DAILY_LIMIT = 5;
const SESSION_COOKIE = 'blocking_sess';
const SESSION_HINT_COOKIE = 'blocking_logged_in';
const ADMIN_COOKIE = 'blocking_admin';

type AppEnv = {
  Bindings: AppBindings;
};

const apiApp = new Hono<AppEnv>().basePath('/api');

apiApp.onError((err, c) => {
  console.error(JSON.stringify({ level: 'error', path: c.req.path, message: err.message }));
  return c.json({ ok: false, error: 'Internal server error' }, 500);
});

// Permissive read-only CORS for MCP & public intelligence endpoints
apiApp.use(
  '/mcp',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Mcp-Session-Id', 'Mcp-Protocol-Version'],
  })
);

apiApp.use(
  '/glossary/*',
  cors({ origin: '*', allowMethods: ['GET', 'OPTIONS'] })
);
apiApp.use(
  '/signals/*',
  cors({ origin: '*', allowMethods: ['GET', 'OPTIONS'] })
);
apiApp.use(
  '/briefs/*',
  cors({ origin: '*', allowMethods: ['GET', 'OPTIONS'] })
);

// Strict origin allowlist for credentialed auth/agent/admin routes
const ALLOWED_ORIGINS = new Set(['https://blocking.net', 'https://www.blocking.net']);

apiApp.use('*', async (c, next) => {
  if (c.req.path === '/api/mcp') return next();
  const origin = c.req.header('origin');
  if (origin) {
    let parsedOrigin = '';
    try {
      parsedOrigin = new URL(origin).origin;
    } catch {
      parsedOrigin = '';
    }
    const reqUrl = (() => {
      try {
        return new URL(c.req.url);
      } catch {
        return null;
      }
    })();
    const isLocalHost =
      reqUrl &&
      (reqUrl.hostname === 'localhost' || reqUrl.hostname === '127.0.0.1') &&
      (parsedOrigin.startsWith('http://localhost:') ||
        parsedOrigin === 'http://localhost' ||
        parsedOrigin.startsWith('http://127.0.0.1:') ||
        parsedOrigin === 'http://127.0.0.1');

    if (ALLOWED_ORIGINS.has(parsedOrigin) || isLocalHost) {
      c.header('Access-Control-Allow-Origin', parsedOrigin);
      c.header('Access-Control-Allow-Credentials', 'true');
      c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
      c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      c.header('Vary', 'Origin');
    }
  }
  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204);
  }
  await next();
});

function getAuthSecret(env: AppBindings): string | null {
  return env.AUTH_SECRET || null;
}

function getClientIp(c: Context<AppEnv>): string {
  return c.req.header('cf-connecting-ip') || '127.0.0.1';
}

function setNoStore(c: Context<AppEnv>) {
  c.header('Cache-Control', 'private, no-store');
}

async function resolveSessionUser(c: Context<AppEnv>): Promise<{ user: AuthUser; sessionId: string } | null> {
  const raw = getCookie(c, SESSION_COOKIE);
  const secret = c.env ? getAuthSecret(c.env) : null;
  if (!raw || !secret || !c.env?.DB) return null;
  const sessionId = await verifySignedToken(raw, secret);
  if (!sessionId) return null;
  const user = await getUserBySessionId(c.env, sessionId);
  if (!user) return null;
  return { user, sessionId };
}

async function isAdminAuthorized(c: Context<AppEnv>): Promise<boolean> {
  const token = c.env?.ADMIN_ACCESS_TOKEN;
  const secret = c.env ? getAuthSecret(c.env) : null;
  if (!token) return false;
  const authHeader = c.req.header('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const provided = authHeader.slice(7).trim();
    if (await timingSafeEqual(provided, token)) return true;
  }
  const cookieVal = getCookie(c, ADMIN_COOKIE);
  if (cookieVal && secret) {
    const verified = await verifySignedToken(cookieVal, `${secret}:admin`);
    if (verified?.startsWith('admin:')) {
      const exp = Number(verified.slice(6));
      if (Number.isFinite(exp) && exp > Date.now()) return true;
    }
  }
  return false;
}

function cookieSecureFlag(c: Context<AppEnv>): boolean {
  try {
    const u = new URL(c.req.url);
    return u.protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https';
  } catch {
    return false;
  }
}

async function issueSessionCookie(c: Context<AppEnv>, user: AuthUser) {
  const secret = getAuthSecret(c.env);
  if (!secret) throw new Error('AUTH_SECRET is not configured');
  const sessionId = await createUserSession(c.env, user);
  const signed = await signToken(sessionId, secret);
  const secure = cookieSecureFlag(c);
  setCookie(c, SESSION_COOKIE, signed, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure,
    maxAge: 30 * 24 * 3600,
  });
  // Non-sensitive hint so anonymous browsers skip /api/auth/me on page load
  setCookie(c, SESSION_HINT_COOKIE, '1', {
    path: '/',
    httpOnly: false,
    sameSite: 'Lax',
    secure,
    maxAge: 30 * 24 * 3600,
  });
}

// 1. Health & Telemetry
apiApp.get('/health', (c) => {
  return c.json({
    ok: true,
    service: 'blocking.net',
    stack: 'Astro 7.5 + Hono 5 + Cloudflare Workers',
    providers: c.env ? getActiveProviders(c.env) : { workersAi: false },
    timestamp: new Date().toISOString(),
  });
});

// 2. Glossary & Static Catalogs
apiApp.get('/glossary', (c) => {
  const q = c.req.query('q') || '';
  const items = searchGlossaryTerms(q);
  return c.json({ ok: true, count: items.length, terms: items });
});

apiApp.get('/glossary/:id', (c) => {
  const term = getGlossaryTerm(c.req.param('id'));
  if (!term) return c.json({ ok: false, error: 'Term not found' }, 404);
  return c.json({ ok: true, term });
});

apiApp.get('/reports', (c) => {
  return c.json({ ok: true, count: REPORT_CATALOG.length, reports: REPORT_CATALOG });
});

// 3. Signals (Daily Roasts) & Research Briefs
apiApp.get('/signals', async (c) => {
  if (!c.env?.DB) return c.json({ ok: true, signals: [] });
  const rawLimit = Number(c.req.query('limit') ?? 20);
  const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.floor(rawLimit))) : 20;
  const signals = await listRoastSignals(c.env.DB, limit);
  return c.json({ ok: true, signals });
});

apiApp.get('/signals/:slug', async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, error: 'Database unavailable' }, 503);
  const signal = await getRoastBySlug(c.env.DB, c.req.param('slug'), false);
  if (!signal) return c.json({ ok: false, error: 'Signal not found' }, 404);
  return c.json({ ok: true, signal });
});

apiApp.get('/briefs', async (c) => {
  if (!c.env?.DB) return c.json({ ok: true, briefs: [] });
  const rawLimit = Number(c.req.query('limit') ?? 20);
  const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.floor(rawLimit))) : 20;
  const briefs = await listPublicBriefs(c.env.DB, limit);
  return c.json({ ok: true, briefs });
});

apiApp.get('/briefs/:slug', async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, error: 'Database unavailable' }, 503);
  const brief = await getBriefBySlug(c.env.DB, c.req.param('slug'), false);
  if (!brief) return c.json({ ok: false, error: 'Brief not found' }, 404);
  return c.json({ ok: true, brief });
});

// 4. R2 Media Proxy (strictly allowlisted to cartoons/*.jpg|png|webp)
const SAFE_MEDIA_KEY = /^cartoons\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/;

apiApp.get('/media/*', async (c) => {
  const key = c.req.path.replace(/^\/api\/media\//, '');
  if (!SAFE_MEDIA_KEY.test(key)) {
    return c.json({ ok: false, error: 'Invalid media key' }, 400);
  }

  if (c.env?.MEDIA) {
    const object = await c.env.MEDIA.get(key);
    if (object) {
      const headers = new Headers();
      const ext = key.split('.').pop()?.toLowerCase();
      const safeMime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      headers.set('content-type', safeMime);
      headers.set('x-content-type-options', 'nosniff');
      headers.set('cache-control', 'public, max-age=31536000, immutable');
      return new Response(object.body, { headers });
    }
  }

  if (c.env?.ASSETS) {
    const assetRes = await c.env.ASSETS.fetch(new URL(`/images/${key}`, c.req.url)).catch(() => null);
    if (assetRes?.ok) {
      const headers = new Headers(assetRes.headers);
      const ext = key.split('.').pop()?.toLowerCase();
      const safeMime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      headers.set('content-type', safeMime);
      headers.set('x-content-type-options', 'nosniff');
      headers.set('cache-control', 'public, max-age=31536000, immutable');
      return new Response(assetRes.body, { headers });
    }
  }

  const titleLabel = escapeXml(
    stripControlChars(key.replace(/^cartoons\//, '').replace(/\.\w+$/, '').replace(/-/g, ' ')).slice(0, 46)
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600" width="960" height="600">
    <defs>
      <pattern id="hatch" width="8" height="8" patternTransform="rotate(35)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="8" stroke="#111215" stroke-width="0.9" stroke-opacity="0.14"/>
      </pattern>
    </defs>
    <rect width="960" height="600" fill="#FAF8F5"/>
    <rect x="24" y="24" width="912" height="552" fill="url(#hatch)" stroke="#111215" stroke-width="2"/>
    <rect x="44" y="44" width="872" height="512" fill="#FAF8F5" stroke="#111215" stroke-width="1"/>
    <rect x="330" y="260" width="300" height="36" fill="#E03E2D"/>
    <text x="480" y="284" text-anchor="middle" font-family="monospace" font-size="14" font-weight="bold" fill="#FFFFFF" letter-spacing="2">BLOCKING EDITORIAL PRESS</text>
    <text x="480" y="345" text-anchor="middle" font-family="Georgia, serif" font-size="24" fill="#111215">${titleLabel || 'SATIRICAL EDITION'}</text>
  </svg>`;
  return new Response(svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'x-content-type-options': 'nosniff',
      'cache-control': 'public, max-age=60',
    },
  });
});

// 5. Dynamic Editorial SVG OpenGraph Card (with strict CSP & control-char sanitization)
apiApp.get('/og', (c) => {
  const title = stripControlChars(c.req.query('title') || 'Blocking the Noise. Decoding AI x On-Chain Reality.').slice(0, 100);
  const kicker = stripControlChars(c.req.query('kicker') || 'BLOCKING.NET · INTELLIGENCE & SATIRE').slice(0, 44);
  const stamp = stripControlChars(c.req.query('stamp') || 'VERIFIED SIGNAL').slice(0, 24);

  const lines = wrapText(title, 30).slice(0, 3);
  const titleSvg = lines
    .map(
      (line, idx) =>
        `<text x="72" y="${260 + idx * 66}" font-family="Georgia, serif" font-size="52" font-weight="700" fill="#111215">${escapeXml(line)}</text>`
    )
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
    <rect width="1200" height="630" fill="#FAF8F5"/>
    <rect x="36" y="36" width="1128" height="558" fill="none" stroke="#111215" stroke-width="2"/>
    <line x1="36" y1="126" x2="1164" y2="126" stroke="#E4E0D5" stroke-width="2"/>
    <text x="72" y="94" font-family="Georgia, serif" font-size="34" font-weight="700" fill="#111215" letter-spacing="4">BLOCKING</text>
    <text x="1128" y="92" text-anchor="end" font-family="monospace" font-size="18" fill="#57534E">blocking.net · Global Edition</text>
    <text x="72" y="182" font-family="monospace" font-size="18" font-weight="700" fill="#3D4CE0" letter-spacing="2">${escapeXml(kicker.toUpperCase())}</text>
    ${titleSvg}
    <g transform="translate(810, 455) rotate(-3)">
      <rect x="0" y="0" width="310" height="62" rx="4" fill="none" stroke="#E03E2D" stroke-width="4"/>
      <text x="155" y="40" text-anchor="middle" font-family="monospace" font-size="22" font-weight="700" fill="#E03E2D" letter-spacing="2">${escapeXml(stamp.toUpperCase())}</text>
    </g>
    <text x="72" y="544" font-family="monospace" font-size="18" fill="#57534E">AI x Blockchain Research, Daily Roasts &amp; Max Block Agent</text>
  </svg>`;

  return new Response(svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'x-content-type-options': 'nosniff',
      'cache-control': 'public, max-age=3600',
    },
  });
});

// 6. Auth & Newsletter Funnel
apiApp.get('/auth/me', async (c) => {
  setNoStore(c);
  const sess = await resolveSessionUser(c);
  const user = sess?.user ?? null;
  let companionRemaining = ANON_COMPANION_DAILY_LIMIT;
  let researchRemaining = user ? USER_RESEARCH_DAILY_LIMIT : 0;

  if (!user && getCookie(c, SESSION_HINT_COOKIE)) {
    deleteCookie(c, SESSION_HINT_COOKIE, { path: '/', secure: cookieSecureFlag(c) });
  }

  if (c.env?.DB) {
    if (user) {
      const q = await getTodayQuota(c.env.DB, `user:${user.id}`);
      companionRemaining = Math.max(0, USER_COMPANION_DAILY_LIMIT - q.companionUsed);
      researchRemaining = Math.max(0, USER_RESEARCH_DAILY_LIMIT - q.researchUsed);
    } else if (c.req.query('includeQuota') === '1') {
      const ip = getClientIp(c);
      const q = await getTodayQuota(c.env.DB, `anon:${ip}`);
      companionRemaining = Math.max(0, ANON_COMPANION_DAILY_LIMIT - q.companionUsed);
    }
  }

  return c.json({
    ok: true,
    authenticated: Boolean(user),
    user,
    quota: {
      companionRemaining,
      researchRemaining,
      anonLimit: ANON_COMPANION_DAILY_LIMIT,
      userResearchLimit: USER_RESEARCH_DAILY_LIMIT,
    },
    turnstileSiteKey: c.env?.TURNSTILE_SITE_KEY || '',
    telegramUrl: c.env?.TELEGRAM_COMMUNITY_URL || 'https://t.me/blocking_net',
  });
});

const emailAuthSchema = z.object({
  email: z.string().email(),
  turnstileToken: z.string().optional(),
});

apiApp.post('/auth/email', async (c) => {
  setNoStore(c);
  if (!c.env?.DB) return c.json({ ok: false, error: 'Database unavailable' }, 503);
  const body = await c.req.json().catch(() => null);
  const parsed = emailAuthSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Please enter a valid email address.' }, 400);
  }

  if (c.env.TURNSTILE_SECRET_KEY) {
    const ts = await verifyTurnstileToken(parsed.data.turnstileToken, c.env.TURNSTILE_SECRET_KEY, getClientIp(c));
    if (!ts.ok) {
      return c.json(
        {
          ok: false,
          code: parsed.data.turnstileToken ? 'TURNSTILE_FAILED' : 'TURNSTILE_REQUIRED',
          error: parsed.data.turnstileToken
            ? 'Human verification failed. Please retry.'
            : 'Please complete human verification first.',
        },
        403
      );
    }
  }

  const user = await getOrCreateUserByEmail(c.env.DB, parsed.data.email);
  await issueSessionCookie(c, user);

  if (c.env.RESEND_API_KEY && user.email) {
    try {
      c.executionCtx?.waitUntil(
        fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${c.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'Max Block <max@blocking.net>',
            to: [user.email],
            subject: 'Max Block is unlocked — Welcome to BLOCKING',
            html: `<p>You now have Max Block companion reads and 5 daily Deep Research briefs on <a href="https://blocking.net">blocking.net</a>.</p><p>Join the live dispatch on <a href="https://t.me/blocking_net">Telegram @blocking_net</a>.</p>`,
          }),
        }).catch(() => undefined)
      );
    } catch {
      // Ignore if executionCtx unavailable in CLI tests
    }
  }

  return c.json({
    ok: true,
    user,
    telegramUrl: c.env.TELEGRAM_COMMUNITY_URL || 'https://t.me/blocking_net',
    message: 'Unlocked! Unlimited companion reads + 5 daily research briefs active.',
  });
});

const xConnectSchema = z.object({
  handle: z.string().min(2).max(40),
  turnstileToken: z.string().optional(),
});

apiApp.post('/auth/x-connect', async (c) => {
  setNoStore(c);
  if (!c.env?.DB) return c.json({ ok: false, error: 'Database unavailable' }, 503);
  const body = await c.req.json().catch(() => null);
  const parsed = xConnectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Enter a valid X handle (e.g. @yourhandle).' }, 400);
  }

  if (c.env.TURNSTILE_SECRET_KEY) {
    const ts = await verifyTurnstileToken(parsed.data.turnstileToken, c.env.TURNSTILE_SECRET_KEY, getClientIp(c));
    if (!ts.ok) {
      return c.json(
        {
          ok: false,
          code: parsed.data.turnstileToken ? 'TURNSTILE_FAILED' : 'TURNSTILE_REQUIRED',
          error: parsed.data.turnstileToken
            ? 'Human verification failed. Please retry.'
            : 'Please complete human verification first.',
        },
        403
      );
    }
  }

  const cleanHandle = parsed.data.handle.trim().replace(/^@+/, '');
  if (!/^[A-Za-z0-9_]{1,30}$/.test(cleanHandle)) {
    return c.json({ ok: false, error: 'Invalid X handle characters.' }, 400);
  }

  const user = await getOrCreateUserByXHandle(c.env.DB, cleanHandle);
  // Until full X OAuth (X_CLIENT_ID / X_CLIENT_SECRET) is wired, refuse handle-only login
  // into privileged or email-verified accounts.
  if (user.role !== 'user' || user.email) {
    return c.json(
      { ok: false, error: 'This handle is linked to a protected account. Please sign in with email.' },
      403
    );
  }
  await issueSessionCookie(c, user);

  return c.json({
    ok: true,
    user,
    telegramUrl: c.env.TELEGRAM_COMMUNITY_URL || 'https://t.me/blocking_net',
    message: `Connected as @${cleanHandle}. Max Block unlocked.`,
  });
});

apiApp.post('/auth/logout', async (c) => {
  setNoStore(c);
  const sess = await resolveSessionUser(c);
  if (sess && c.env) {
    await deleteUserSession(c.env, sess.sessionId);
  }
  const secure = cookieSecureFlag(c);
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure });
  deleteCookie(c, SESSION_HINT_COOKIE, { path: '/', secure });
  return c.json({ ok: true });
});

apiApp.post('/subscribe', async (c) => {
  setNoStore(c);
  if (!c.env?.DB) return c.json({ ok: false, error: 'Database unavailable' }, 503);
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({ email: z.string().email(), source: z.string().max(64).optional() }).safeParse(body);
  if (!parsed.success) return c.json({ ok: false, error: 'Invalid email address.' }, 400);

  // Subscribe-only: never issue a session cookie here (use Turnstile-gated /api/auth/email to unlock Max Block).
  await recordSubscriber(c.env.DB, parsed.data.email, parsed.data.source || 'dispatch');

  return c.json({
    ok: true,
    message: 'Subscribed to the 07:00 UTC BLOCKING Signal Briefing. Open Ask Max to unlock companion access.',
    telegramUrl: c.env.TELEGRAM_COMMUNITY_URL || 'https://t.me/blocking_net',
  });
});

// 7. Max Block Agent Routes
apiApp.get('/agent/quota', async (c) => {
  setNoStore(c);
  const sess = await resolveSessionUser(c);
  const user = sess?.user ?? null;
  if (!c.env?.DB) {
    return c.json({
      ok: true,
      authenticated: Boolean(user),
      companionRemaining: ANON_COMPANION_DAILY_LIMIT,
      researchRemaining: user ? USER_RESEARCH_DAILY_LIMIT : 0,
    });
  }
  const ip = getClientIp(c);
  if (user) {
    const q = await getTodayQuota(c.env.DB, `user:${user.id}`);
    return c.json({
      ok: true,
      authenticated: true,
      companionRemaining: Math.max(0, USER_COMPANION_DAILY_LIMIT - q.companionUsed),
      researchRemaining: Math.max(0, USER_RESEARCH_DAILY_LIMIT - q.researchUsed),
    });
  }
  const q = await getTodayQuota(c.env.DB, `anon:${ip}`);
  return c.json({
    ok: true,
    authenticated: false,
    companionRemaining: Math.max(0, ANON_COMPANION_DAILY_LIMIT - q.companionUsed),
    researchRemaining: 0,
  });
});

const companionSchema = z.object({
  pageTitle: z.string().max(300).default('BLOCKING'),
  pageUrl: z.string().max(500).default('https://blocking.net'),
  pageExcerpt: z.string().max(8000).default(''),
  selectedText: z.string().max(2500).optional(),
  prompt: z.string().max(1000).optional(),
  mode: z.enum(['roast', 'alpha', 'decode', 'eli5', 'ask']).default('alpha'),
  turnstileToken: z.string().optional(),
});

apiApp.post('/agent/companion', async (c) => {
  setNoStore(c);
  const body = await c.req.json().catch(() => null);
  const parsed = companionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid companion request payload.' }, 400);
  }

  const sess = await resolveSessionUser(c);
  const user = sess?.user ?? null;
  const ip = getClientIp(c);
  let remaining = USER_COMPANION_DAILY_LIMIT;

  if (c.env?.DB) {
    if (user) {
      const q = await getTodayQuota(c.env.DB, `user:${user.id}`);
      const res = await consumeQuotaAtomic(c.env.DB, q.identifierHash, 'companion', USER_COMPANION_DAILY_LIMIT);
      if (!res.allowed) {
        return c.json({ ok: false, code: 'USER_LIMIT', error: 'Daily companion fair-use ceiling reached.' }, 429);
      }
      remaining = Math.max(0, USER_COMPANION_DAILY_LIMIT - res.used);
    } else {
      if (parsed.data.turnstileToken && c.env.TURNSTILE_SECRET_KEY) {
        const ts = await verifyTurnstileToken(parsed.data.turnstileToken, c.env.TURNSTILE_SECRET_KEY, ip);
        if (!ts.ok) {
          return c.json({ ok: false, code: 'TURNSTILE_FAILED', error: ts.error || 'Bot check failed' }, 403);
        }
      }
      const q = await getTodayQuota(c.env.DB, `anon:${ip}`);
      const res = await consumeQuotaAtomic(c.env.DB, q.identifierHash, 'companion', ANON_COMPANION_DAILY_LIMIT);
      if (!res.allowed) {
        return c.json(
          {
            ok: false,
            code: 'QUOTA_EXCEEDED',
            error: "You've used today's 3 free companion reads.",
            remaining: 0,
          },
          429
        );
      }
      remaining = Math.max(0, ANON_COMPANION_DAILY_LIMIT - res.used);
    }
  }

  const { stream, provider } = await streamCompanionResponse(c.env, parsed.data);

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-blocking-provider': provider,
      'x-blocking-remaining': String(remaining),
    },
  });
});

const researchSchema = z.object({
  query: z.string().min(3).max(240),
  forceRefresh: z.boolean().optional(),
  isPrivate: z.boolean().optional(),
});

apiApp.post('/agent/research', async (c) => {
  setNoStore(c);
  if (!c.env?.DB) return c.json({ ok: false, error: 'Database unavailable' }, 503);
  const sess = await resolveSessionUser(c);
  const user = sess?.user ?? null;
  if (!user) {
    return c.json(
      {
        ok: false,
        code: 'AUTH_REQUIRED',
        error: 'Unlock free with Email or X to run live Deep Research briefs.',
      },
      401
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = researchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Enter a topic, token, or protocol (3-240 chars).' }, 400);
  }

  if (!parsed.data.forceRefresh) {
    const cached = await findRecentBriefByQuery(c.env.DB, parsed.data.query, 6);
    if (cached) {
      return c.json({ ok: true, cached: true, brief: cached, url: `/briefs/${cached.slug}` });
    }
  }

  const quota = await getTodayQuota(c.env.DB, `user:${user.id}`);
  const consumed = await consumeQuotaAtomic(c.env.DB, quota.identifierHash, 'research', USER_RESEARCH_DAILY_LIMIT);
  if (!consumed.allowed) {
    return c.json(
      {
        ok: false,
        code: 'RESEARCH_LIMIT',
        error: 'Daily 5/5 Deep Research limit reached. Join @blocking_net on Telegram for live community requests.',
      },
      429
    );
  }

  const generated = await runDeepResearch(c.env, parsed.data.query);
  const saved = await saveResearchBrief(c.env.DB, {
    query: parsed.data.query,
    topicTag: generated.topicTag,
    verdictBadge: generated.verdictBadge,
    summaryMd: generated.summaryMd,
    xSentimentScore: generated.xSentimentScore,
    keyRisks: generated.keyRisks,
    telemetry: generated.telemetry,
    isPublic: parsed.data.isPrivate ? false : true,
    authorUserId: user.id,
  });

  return c.json({
    ok: true,
    cached: false,
    brief: saved,
    url: `/briefs/${saved.slug}`,
    researchRemaining: Math.max(0, USER_RESEARCH_DAILY_LIMIT - consumed.used),
  });
});

// 8. Admin Studio Routes
apiApp.post('/admin/login', async (c) => {
  setNoStore(c);
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const tokenInput = typeof body?.token === 'string' ? body.token.trim() : '';
  const expected = c.env?.ADMIN_ACCESS_TOKEN;
  const secret = c.env ? getAuthSecret(c.env) : null;
  if (!expected || !secret || !tokenInput || !(await timingSafeEqual(tokenInput, expected))) {
    return c.json({ ok: false, error: 'Invalid admin access token.' }, 401);
  }
  const expiresAt = Date.now() + 7 * 24 * 3600 * 1000;
  const signed = await signToken(`admin:${expiresAt}`, `${secret}:admin`);
  setCookie(c, ADMIN_COOKIE, signed, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: cookieSecureFlag(c),
    maxAge: 7 * 24 * 3600,
  });
  return c.json({ ok: true });
});

apiApp.post('/admin/logout', (c) => {
  setNoStore(c);
  deleteCookie(c, ADMIN_COOKIE, { path: '/', secure: cookieSecureFlag(c) });
  return c.json({ ok: true });
});

apiApp.get('/admin/stats', async (c) => {
  setNoStore(c);
  if (!(await isAdminAuthorized(c))) {
    return c.json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!c.env?.DB) return c.json({ ok: false, error: 'DB unavailable' }, 503);

  const [roasts, briefs, subsCount, usersCount] = await Promise.all([
    listRoastSignals(c.env.DB, 30, true),
    listPublicBriefs(c.env.DB, 20),
    c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM subscribers`).first<{ cnt: number }>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM users`).first<{ cnt: number }>(),
  ]);

  return c.json({
    ok: true,
    providers: getActiveProviders(c.env),
    counts: {
      roasts: roasts.length,
      briefs: briefs.length,
      subscribers: Number(subsCount?.cnt ?? 0),
      users: Number(usersCount?.cnt ?? 0),
    },
    roasts,
    briefs,
  });
});

apiApp.post('/admin/roast/generate', async (c) => {
  setNoStore(c);
  if (!(await isAdminAuthorized(c))) {
    return c.json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!c.env?.DB) return c.json({ ok: false, error: 'DB unavailable' }, 503);

  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const topic = typeof body?.topic === 'string' && body.topic.trim().length >= 3 ? body.topic.trim() : 'AI agent token launches';
  const generateImage = body?.generateImage !== false;

  const draft = await generateRoastDraft(c.env, topic);
  let mediaR2Key: string | null = null;
  let mediaProvider = 'none';

  if (generateImage) {
    const img = await generateCartoonImageToR2(c.env, draft.slug, draft.cartoonPrompt);
    if (img) {
      mediaR2Key = img.r2Key;
      mediaProvider = img.provider;
    }
  }

  const saved = await upsertRoastSignal(c.env.DB, {
    ...draft,
    mediaR2Key,
    status: body?.publishImmediately ? 'published' : 'draft',
  });

  return c.json({ ok: true, roast: saved, mediaProvider });
});

apiApp.post('/admin/roast/publish', async (c) => {
  setNoStore(c);
  if (!(await isAdminAuthorized(c))) {
    return c.json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!c.env?.DB) return c.json({ ok: false, error: 'DB unavailable' }, 503);

  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
  if (!slug) return c.json({ ok: false, error: 'Missing slug' }, 400);

  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE roast_signals SET status = 'published', published_at = ? WHERE slug = ?`)
    .bind(now, slug)
    .run();

  const roast = await getRoastBySlug(c.env.DB, slug, true);
  if (!roast) return c.json({ ok: false, error: 'Roast not found' }, 404);

  let telegramSent = false;
  if (body?.broadcastTelegram && c.env.TELEGRAM_BOT_TOKEN && c.env.TELEGRAM_CHAT_ID) {
    const msg = `🔥 <b>${escapeHtml(roast.title)}</b>\n\n[${escapeHtml(roast.verdictStamp)}]\n\n${escapeHtml(roast.roastBody.slice(0, 320))}...\n\nRead full roast: https://blocking.net/signals/${roast.slug}`;
    const tgRes = await fetch(`https://api.telegram.org/bot${c.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: c.env.TELEGRAM_CHAT_ID, text: msg, parse_mode: 'HTML' }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    telegramSent = Boolean(tgRes?.ok);
  }

  return c.json({ ok: true, roast, telegramSent });
});

apiApp.post('/admin/seed-cartoons', async (c) => {
  setNoStore(c);
  if (!(await isAdminAuthorized(c))) {
    return c.json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!c.env?.DB) return c.json({ ok: false, error: 'DB unavailable' }, 503);

  const body = (await c.req.json().catch(() => ({}))) as { slug?: string; limit?: number; force?: boolean };
  const rawLim = Number(body?.limit ?? 2);
  const limit = Number.isFinite(rawLim) ? Math.min(6, Math.max(1, Math.floor(rawLim))) : 2;
  const roasts = await listRoastSignals(c.env.DB, 20, true);
  const targets = body?.slug
    ? roasts.filter((r) => r.slug === body.slug)
    : roasts.filter((r) => body?.force || !r.mediaR2Key).slice(0, limit);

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

apiApp.put('/admin/stage/:name', async (c) => {
  setNoStore(c);
  if (!(await isAdminAuthorized(c))) {
    return c.json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!c.env?.MEDIA) return c.json({ ok: false, error: 'R2 unavailable' }, 503);
  const name = c.req.param('name').replace(/[^a-zA-Z0-9._-]/g, '');
  if (!name) return c.json({ ok: false, error: 'Invalid name' }, 400);
  const body = await c.req.arrayBuffer();
  await c.env.MEDIA.put(`__stage/${name}`, body, {
    httpMetadata: { contentType: c.req.header('content-type') || 'application/octet-stream' },
  });
  return c.json({ ok: true, key: `__stage/${name}`, bytes: body.byteLength });
});

// 9. Native Model Context Protocol (MCP) JSON-RPC 2.0 Endpoint for AI Agents (2026-07-28 + 2025-03-26)
apiApp.all('/mcp', async (c) => {
  if (c.req.method === 'GET') {
    return c.json({
      name: 'blocking-net-mcp',
      version: '1.2.0',
      protocol: '2026-07-28',
      supportedProtocols: ['2026-07-28', '2025-03-26'],
      description: 'BLOCKING (blocking.net) AI x Blockchain intelligence MCP server',
      tools: [
        'get_latest_roasts',
        'search_research_briefs',
        'list_reports',
        'list_learn_guides',
        'lookup_glossary_term',
        'get_site_overview',
      ],
    });
  }

  const rpc = (await c.req.json().catch(() => null)) as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: {
      name?: string;
      uri?: string;
      arguments?: Record<string, unknown>;
      protocolVersion?: string;
      _meta?: Record<string, unknown>;
    };
  } | null;

  if (!rpc || !rpc.method) {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }, 400);
  }

  const id = rpc.id ?? null;

  // Enforce MCP 2026-07-28 Mcp-Method / Mcp-Name / MCP-Protocol-Version header parity when supplied
  const hdrMethod = c.req.header('mcp-method');
  const hdrName = c.req.header('mcp-name');
  const hdrVer = c.req.header('mcp-protocol-version');
  const metaVer = rpc.params?._meta?.['io.modelcontextprotocol/protocolVersion'];
  const expectedName = rpc.params?.name ?? rpc.params?.uri;
  if (
    (hdrMethod && hdrMethod !== rpc.method) ||
    (hdrName && (!expectedName || hdrName !== expectedName)) ||
    (hdrVer === '2026-07-28' &&
      (!hdrMethod || (expectedName && !hdrName) || metaVer !== '2026-07-28')) ||
    (hdrVer && typeof metaVer === 'string' && hdrVer !== metaVer)
  ) {
    return c.json({ jsonrpc: '2.0', id, error: { code: -32020, message: 'HeaderMismatch' } }, 400);
  }

  if (rpc.method === 'initialize') {
    const requestedProto = rpc.params?.protocolVersion;
    const protocolVersion =
      requestedProto === '2026-07-28' ? '2026-07-28' : requestedProto === '2024-11-05' ? '2024-11-05' : '2025-03-26';
    return c.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'blocking-net', version: '1.2.0' },
      },
    });
  }

  if (rpc.method === 'notifications/initialized') {
    return c.body(null, 202);
  }

  if (rpc.method === 'tools/list') {
    return c.json({
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'get_latest_roasts',
            description: 'Fetch latest satirical Daily Roast signals auditing AI x Crypto launches.',
            inputSchema: {
              type: 'object',
              properties: { limit: { type: 'number', description: 'Max items (1-10)' } },
            },
          },
          {
            name: 'search_research_briefs',
            description: 'Search public AI x Blockchain Deep Research briefs on blocking.net.',
            inputSchema: {
              type: 'object',
              properties: { query: { type: 'string', description: 'Optional keyword filter' } },
            },
          },
          {
            name: 'list_reports',
            description: 'List flagship Deep Dive research reports on blocking.net.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'list_learn_guides',
            description: 'List structured Learn Hub guides across beginner, builder, and skeptic tracks.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'lookup_glossary_term',
            description: 'Look up canonical definition and cynic translation for an AI/Web3 term.',
            inputSchema: {
              type: 'object',
              properties: { query: { type: 'string', description: 'Term ID or keyword' } },
              required: ['query'],
            },
          },
          {
            name: 'get_site_overview',
            description: 'Return BLOCKING editorial sections, URLs, partnership contact, and Max Block capabilities.',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      },
    });
  }

  if (rpc.method === 'tools/call') {
    const toolName = String(rpc.params?.name ?? '');
    const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;

    if (toolName === 'get_latest_roasts') {
      const rawL = Number(args.limit ?? 5);
      const limit = Number.isFinite(rawL) ? Math.min(10, Math.max(1, Math.floor(rawL))) : 5;
      const roasts = c.env?.DB ? await listRoastSignals(c.env.DB, limit) : [];
      const sanitized = roasts.map(({ cartoonPrompt: _cp, ...rest }) => ({
        ...rest,
        url: `https://blocking.net/signals/${rest.slug}`,
      }));
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(sanitized, null, 2) }] },
      });
    }

    if (toolName === 'search_research_briefs') {
      const q = String(args.query ?? '').toLowerCase();
      const briefs = c.env?.DB ? await listPublicBriefs(c.env.DB, 20) : [];
      const filtered = (
        q
          ? briefs.filter(
              (b) =>
                b.query.toLowerCase().includes(q) ||
                b.topicTag.toLowerCase().includes(q) ||
                b.summaryMd.toLowerCase().includes(q)
            )
          : briefs.slice(0, 5)
      ).map((b) => ({ ...b, url: `https://blocking.net/briefs/${b.slug}` }));
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(filtered, null, 2) }] },
      });
    }

    if (toolName === 'list_reports') {
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(REPORT_CATALOG, null, 2) }] },
      });
    }

    if (toolName === 'list_learn_guides') {
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(LEARN_CATALOG, null, 2) }] },
      });
    }

    if (toolName === 'lookup_glossary_term') {
      const q = String(args.query ?? '');
      const matches = searchGlossaryTerms(q).slice(0, 5);
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: matches.length
                ? JSON.stringify(matches, null, 2)
                : `No exact glossary match for "${q}". Total terms: ${GLOSSARY_TERMS.length}.`,
            },
          ],
        },
      });
    }

    if (toolName === 'get_site_overview') {
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  brand: 'BLOCKING',
                  url: 'https://blocking.net',
                  sections: ['/signals', '/reports/', '/learn/', '/glossary/', '/briefs', '/about/'],
                  llmsTxt: 'https://blocking.net/llms.txt',
                  partnershipsEmail: 'ecosystem@blocking.net',
                  community: { telegram: 'https://t.me/blocking_net', x: 'https://x.com/blocking_net' },
                },
                null,
                2
              ),
            },
          ],
        },
      });
    }

    return c.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } });
  }

  return c.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unsupported method: ${rpc.method}` } });
});

function stripControlChars(str: string): string {
  return str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function escapeXml(str: string): string {
  return stripControlChars(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > maxChars && current) {
      lines.push(current.trim());
      current = w;
    } else {
      current = (current + ' ' + w).trim();
    }
  }
  if (current) lines.push(current.trim());
  return lines;
}

export default apiApp;
export type ApiAppType = typeof apiApp;
