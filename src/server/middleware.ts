import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { cors } from 'hono/cors';
import { getUserBySessionId, isValidAdminSession } from './db/sessions';
import { normalizeClientIp, sha256Hex, timingSafeEqual } from './security/crypto';
import type { AppBindings, AuthUser } from './types';

export interface AppVariables {
  user: AuthUser | null;
  sessionId: string | null;
  clientIp: string;
}

export interface AppEnv {
  Bindings: AppBindings;
  Variables: AppVariables;
}

export const SESSION_COOKIE = 'blocking_sess';
export const SESSION_HINT_COOKIE = 'blocking_logged_in';
export const GUEST_COOKIE = 'blocking_guest';
export const GUEST_HINT_COOKIE = 'blocking_guest_hint';
export const ADMIN_COOKIE = 'blocking_admin';

export const ANON_COMPANION_DAILY_LIMIT = 3;
export const USER_COMPANION_DAILY_LIMIT = 60;
export const USER_RESEARCH_DAILY_LIMIT = 5;
export const USER_DAILY_REFUND_LIMIT = 5;

export function logJson(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const line = JSON.stringify({ event, ts: new Date().toISOString(), ...meta });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function safeWaitUntil(c: Context<AppEnv>, promise: Promise<unknown>): void {
  try {
    c.executionCtx?.waitUntil(promise);
  } catch {
    void promise.catch(() => undefined);
  }
}

export function setNoStore(c: Context<AppEnv>): void {
  c.header('Cache-Control', 'private, no-store');
  c.header('Pragma', 'no-cache');
}

export function cookieSecureFlag(c: Context<AppEnv>): boolean {
  try {
    return new URL(c.req.url).protocol === 'https:';
  } catch {
    return true;
  }
}

export function getNormalizedClientIp(c: Context<AppEnv>): string {
  const raw =
    c.req.header('cf-connecting-ip') ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';
  return normalizeClientIp(raw);
}

export function expectedTurnstileHostnames(c: Context<AppEnv>): string[] {
  const out = new Set<string>();
  try {
    out.add(new URL(c.req.url).hostname.toLowerCase());
  } catch {
    // ignore
  }
  if (c.env?.SITE_URL) {
    try {
      const host = new URL(c.env.SITE_URL).hostname.toLowerCase();
      out.add(host);
      out.add(host.startsWith('www.') ? host.slice(4) : `www.${host}`);
    } catch {
      // ignore
    }
  }
  return [...out];
}

export function isLocalhostRequest(c: Context<AppEnv>): boolean {
  try {
    const h = new URL(c.req.url).hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  } catch {
    return false;
  }
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Public read-only CORS middleware (`origin: '*'`, no credentials).
 * Never combined with `credentialedCors` on the same route.
 */
export const publicReadCors: MiddlewareHandler<AppEnv> = cors({
  origin: '*',
  allowMethods: ['GET', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Accept'],
  maxAge: 86400,
});

/**
 * Public MCP CORS middleware (allows MCP 2026-07-28 parity headers & exposes session headers).
 */
export const mcpCors: MiddlewareHandler<AppEnv> = cors({
  origin: '*',
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  allowHeaders: [
    'Accept',
    'Content-Type',
    'MCP-Protocol-Version',
    'Mcp-Method',
    'Mcp-Name',
    'Mcp-Session-Id',
  ],
  exposeHeaders: ['MCP-Protocol-Version', 'Mcp-Session-Id'],
  maxAge: 86400,
});

/**
 * Credentialed CORS strictly derived from `env.SITE_URL` + localhost dev origins.
 */
export const credentialedCors: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header('origin');
  const allowed = new Set<string>(['https://blocking.net', 'https://www.blocking.net']);
  if (c.env?.SITE_URL) {
    try {
      const u = new URL(c.env.SITE_URL);
      allowed.add(u.origin);
      if (u.hostname.startsWith('www.')) {
        allowed.add(`${u.protocol}//${u.hostname.slice(4)}`);
      } else {
        allowed.add(`${u.protocol}//www.${u.hostname}`);
      }
    } catch {
      // ignore invalid SITE_URL
    }
  }

  const isAllowedOrigin = Boolean(
    origin &&
      (allowed.has(origin) ||
        /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin))
  );

  if (c.req.method === 'OPTIONS') {
    if (isAllowedOrigin && origin) {
      c.header('Access-Control-Allow-Origin', origin);
      c.header('Access-Control-Allow-Credentials', 'true');
      c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      c.header('Vary', 'Origin');
    }
    return c.body(null, 204);
  }

  await next();

  if (isAllowedOrigin && origin) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Vary', 'Origin');
  }
};

/**
 * Checks Cloudflare Workers Rate Limiting binding (`AGENT_RATE_LIMITER`).
 * Fails CLOSED when the binding exists and throws, logging structured JSON.
 */
export async function checkBurstRateLimit(
  c: Context<AppEnv>,
  scope: string,
  keyIdentifier: string
): Promise<boolean> {
  const limiter = c.env?.AGENT_RATE_LIMITER;
  if (!limiter) return true;
  try {
    const keyHash = await sha256Hex(`${scope}:${keyIdentifier}`);
    const res = await limiter.limit({ key: `${scope}:${keyHash.slice(0, 24)}` });
    return Boolean(res.success);
  } catch (err) {
    logJson('error', 'rate_limiter_error', {
      scope,
      mode: 'fail_closed',
      message: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export async function resolveSessionUser(
  c: Context<AppEnv>
): Promise<{ user: AuthUser; sessionId: string } | null> {
  const sessionId = getCookie(c, SESSION_COOKIE);
  if (!sessionId || !c.env?.DB) return null;
  const user = await getUserBySessionId(c.env.DB, sessionId);
  if (!user) return null;
  return { user, sessionId };
}

export const optionalAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const sess = await resolveSessionUser(c);
  c.set('user', sess?.user ?? null);
  c.set('sessionId', sess?.sessionId ?? null);
  c.set('clientIp', getNormalizedClientIp(c));
  await next();
};

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  setNoStore(c);
  const sess = await resolveSessionUser(c);
  if (!sess) {
    return c.json({ ok: false, code: 'UNAUTHORIZED', error: 'Sign in required' }, 401);
  }
  c.set('user', sess.user);
  c.set('sessionId', sess.sessionId);
  c.set('clientIp', getNormalizedClientIp(c));
  await next();
};

export async function isAdminAuthorized(c: Context<AppEnv>): Promise<boolean> {
  const authHeader = c.req.header('authorization');
  if (authHeader?.startsWith('Bearer ') && c.env?.ADMIN_ACCESS_TOKEN) {
    const presented = authHeader.slice(7).trim();
    if (presented && (await timingSafeEqual(presented, c.env.ADMIN_ACCESS_TOKEN))) {
      return true;
    }
  }
  const cookie = getCookie(c, ADMIN_COOKIE);
  if (!cookie || !c.env?.DB) return false;
  return isValidAdminSession(c.env.DB, cookie);
}

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  setNoStore(c);
  if (!(await isAdminAuthorized(c))) {
    return c.json({ ok: false, code: 'UNAUTHORIZED', error: 'Unauthorized' }, 401);
  }
  await next();
};
