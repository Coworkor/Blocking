const encoder = new TextEncoder();
const hmacKeyCache = new Map<string, CryptoKey>();

export async function sha256Hex(input: string): Promise<string> {
  const bytes = encoder.encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: BufferSource, b: BufferSource) => boolean;
  };
  if (typeof subtle.timingSafeEqual === 'function') {
    return subtle.timingSafeEqual(da, db);
  }
  const ba = new Uint8Array(da);
  const bb = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  const cached = hmacKeyCache.get(secret);
  if (cached) return cached;
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  if (hmacKeyCache.size > 16) hmacKeyCache.clear();
  hmacKeyCache.set(secret, key);
  return key;
}

export async function signToken(payload: string, secret: string): Promise<string> {
  const key = await getHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const b64 = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${payload}.${b64}`;
}

export async function hmacHex(payload: string, secret: string): Promise<string> {
  const key = await getHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifySignedToken(token: string, secret: string): Promise<string | null> {
  const idx = token.lastIndexOf('.');
  if (idx <= 0) return null;
  const payload = token.slice(0, idx);
  const expected = await signToken(payload, secret);
  return (await timingSafeEqual(token, expected)) ? payload : null;
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'topic'
  );
}

export function randomId(prefix = ''): string {
  const uuid = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return prefix ? `${prefix}_${uuid}` : uuid;
}

export function randomHex(byteLength = 8): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates a uniform 6-digit numeric OTP using rejection sampling (zero modulo bias).
 */
export function generateSixDigitOtp(): string {
  const range = 1_000_000;
  const maxValid = Math.floor(0x1_0000_0000 / range) * range;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    const val = buf[0];
    if (val < maxValid) {
      return String(val % range).padStart(6, '0');
    }
  }
}

/**
 * Normalizes IPv4 exactly and collapses IPv6 addresses to their `/64` network prefix
 * so attackers rotating addresses within one `/64` subnet cannot bypass rate limits or quotas.
 */
export function normalizeClientIp(raw: string): string {
  const trimmed = String(raw || '').trim().toLowerCase();
  if (!trimmed) return 'unknown';
  if (!trimmed.includes(':')) return trimmed;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:192.0.2.1
  const mappedV4 = trimmed.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mappedV4) return mappedV4[1];

  // Expand `::` shorthand to 8 hextets
  const withoutZone = trimmed.split('%')[0];
  const halves = withoutZone.split('::');
  let parts: string[];
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves[1] ? halves[1].split(':') : [];
    const missing = Math.max(0, 8 - left.length - right.length);
    parts = [...left, ...Array(missing).fill('0'), ...right];
  } else {
    parts = withoutZone.split(':');
  }
  if (parts.length < 4) return withoutZone;
  const prefix = parts.slice(0, 4).map((p) => p.replace(/^0+/, '') || '0');
  return `${prefix.join(':')}::/64`;
}

export function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function isSafeHttpsUrl(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s || /[\u0000-\u001F\u007F]/.test(s) || s.startsWith('//')) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface TurnstileVerifyOptions {
  remoteIp?: string;
  expectedAction?: string;
  expectedHostnames?: string[];
}

export async function verifyTurnstileToken(
  token: string | undefined,
  secret: string | undefined,
  optsOrIp?: string | TurnstileVerifyOptions
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  if (!secret) {
    return { ok: true, skipped: true };
  }
  if (!token) {
    return { ok: false, error: 'Missing Turnstile verification token' };
  }
  const opts: TurnstileVerifyOptions =
    typeof optsOrIp === 'string' ? { remoteIp: optsOrIp } : optsOrIp ?? {};

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token);
    if (opts.remoteIp && !opts.remoteIp.endsWith('::/64') && opts.remoteIp !== 'unknown') {
      form.set('remoteip', opts.remoteIp);
    }

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      console.warn(JSON.stringify({ event: 'turnstile_upstream_error', status: res.status }));
      return { ok: false, error: `Turnstile upstream HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
      'error-codes'?: string[];
    };
    if (!data.success) {
      const codes = (data['error-codes'] ?? ['verification-failed']).join(', ');
      console.warn(JSON.stringify({ event: 'turnstile_rejected', codes }));
      return { ok: false, error: codes };
    }
    if (opts.expectedAction && data.action !== opts.expectedAction) {
      console.warn(
        JSON.stringify({
          event: 'turnstile_action_mismatch',
          expected: opts.expectedAction,
          got: data.action ?? null,
        })
      );
      return { ok: false, error: 'Turnstile action mismatch' };
    }
    if (
      opts.expectedHostnames &&
      opts.expectedHostnames.length > 0 &&
      data.hostname &&
      !opts.expectedHostnames.includes(data.hostname.toLowerCase())
    ) {
      console.warn(
        JSON.stringify({
          event: 'turnstile_hostname_mismatch',
          expected: opts.expectedHostnames,
          got: data.hostname,
        })
      );
      return { ok: false, error: 'Turnstile hostname mismatch' };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Turnstile verification timeout';
    console.warn(JSON.stringify({ event: 'turnstile_exception', message }));
    return { ok: false, error: message };
  }
}
