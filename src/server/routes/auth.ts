import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { recordSubscriber } from '../db/content';
import { currentUtcDate, getTodayQuota } from '../db/quotas';
import {
  createSession,
  deleteSession,
  getOrCreateUserByEmail,
  requestEmailOtp,
  rollbackEmailOtp,
  verifyEmailOtp,
} from '../db/sessions';
import {
  ANON_COMPANION_DAILY_LIMIT,
  GUEST_COOKIE,
  GUEST_HINT_COOKIE,
  SESSION_COOKIE,
  SESSION_HINT_COOKIE,
  USER_COMPANION_DAILY_LIMIT,
  USER_RESEARCH_DAILY_LIMIT,
  checkBurstRateLimit,
  cookieSecureFlag,
  credentialedCors,
  expectedTurnstileHostnames,
  getNormalizedClientIp,
  isLocalhostRequest,
  logJson,
  resolveSessionUser,
  safeWaitUntil,
  setNoStore,
  type AppEnv,
} from '../middleware';
import {
  generateSixDigitOtp,
  hmacHex,
  sha256Hex,
  verifySignedToken,
  verifyTurnstileToken,
} from '../security/crypto';

const requestOtpSchema = z.object({
  email: z.email().trim().max(180),
  turnstileToken: z.string().optional(),
});

const verifyOtpSchema = z.object({
  email: z.email().trim().max(180),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

const subscribeSchema = z.object({
  email: z.email().trim().max(180),
  source: z.string().trim().max(64).optional(),
  turnstileToken: z.string().optional(),
});

function getAuthSecret(env?: { AUTH_SECRET?: string }): string | null {
  return env?.AUTH_SECRET && env.AUTH_SECRET.trim().length >= 8 ? env.AUTH_SECRET : null;
}

export async function isValidGuestCookie(
  c: Parameters<typeof getCookie>[0],
  env?: { AUTH_SECRET?: string },
  ipBucket?: string
): Promise<boolean> {
  const token = getCookie(c, GUEST_COOKIE);
  const secret = getAuthSecret(env);
  if (!token || !secret || !ipBucket) return false;
  const payload = await verifySignedToken(token, secret);
  if (!payload) return false;
  const [kind, day, boundIp] = payload.split('|');
  return kind === 'guest' && day === currentUtcDate() && boundIp === ipBucket;
}

async function sendResendEmail(
  apiKey: string,
  payload: { to: string; subject: string; text: string; html: string }
): Promise<boolean> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'BLOCKING <max@blocking.net>',
        to: [payload.to],
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      logJson('warn', 'resend_send_failed', { status: res.status });
      return false;
    }
    return true;
  } catch (err) {
    logJson('warn', 'resend_send_error', {
      message: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.use('/auth/*', credentialedCors);
authRoutes.use('/subscribe', credentialedCors);

authRoutes.get('/auth/me', async (c) => {
  setNoStore(c);
  const sess = await resolveSessionUser(c);
  const user = sess?.user ?? null;
  const ipBucket = getNormalizedClientIp(c);
  const secure = cookieSecureFlag(c);

  if (!user && getCookie(c, SESSION_HINT_COOKIE)) {
    deleteCookie(c, SESSION_HINT_COOKIE, { path: '/', secure });
  }

  let companionUsed = 0;
  let researchUsed = 0;
  if (c.env?.DB) {
    if (user) {
      const q = await getTodayQuota(c.env.DB, `user:${user.id}`);
      companionUsed = q.companionUsed;
      researchUsed = q.researchUsed;
    } else if (c.req.query('includeQuota') === '1') {
      const q = await getTodayQuota(c.env.DB, `anon:${ipBucket}`);
      companionUsed = q.companionUsed;
    }
  }

  const companionLimit = user ? USER_COMPANION_DAILY_LIMIT : ANON_COMPANION_DAILY_LIMIT;
  const researchLimit = user ? USER_RESEARCH_DAILY_LIMIT : 0;
  const guestPassActive = await isValidGuestCookie(c, c.env, ipBucket);
  if (!guestPassActive && getCookie(c, GUEST_HINT_COOKIE)) {
    deleteCookie(c, GUEST_HINT_COOKIE, { path: '/', secure });
  }

  return c.json({
    ok: true,
    authenticated: Boolean(user),
    user,
    quotas: {
      companionUsed,
      companionLimit,
      companionRemaining: Math.max(0, companionLimit - companionUsed),
      researchUsed,
      researchLimit,
      researchRemaining: Math.max(0, researchLimit - researchUsed),
    },
    turnstileSiteKey: c.env?.TURNSTILE_SITE_KEY || '',
    emailAuthReady: Boolean(c.env?.RESEND_API_KEY) || isLocalhostRequest(c),
    xOAuthEnabled: false,
    guestPassActive,
  });
});

// Retired zero-verification legacy endpoints
authRoutes.post('/auth/email', (c) => {
  setNoStore(c);
  return c.json(
    {
      ok: false,
      code: 'GONE',
      error: 'Passwordless direct email login has been replaced by verified 6-digit Email OTP.',
    },
    410
  );
});

authRoutes.post('/auth/x-connect', (c) => {
  setNoStore(c);
  return c.json(
    {
      ok: false,
      code: 'GONE',
      error: 'Unverified X handle login has been retired. Sign in with a verified Email OTP instead.',
    },
    410
  );
});

authRoutes.post('/auth/email/request-otp', async (c) => {
  setNoStore(c);
  const ipBucket = getNormalizedClientIp(c);

  if (!(await checkBurstRateLimit(c, 'otp_ip', ipBucket))) {
    c.header('Retry-After', '60');
    return c.json(
      { ok: false, code: 'RATE_LIMITED', error: 'Too many code requests. Please wait a minute.', retryAfter: 60 },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = requestOtpSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Please enter a valid email address.' }, 400);
  }

  const isLocal = isLocalhostRequest(c);
  if (!c.env?.RESEND_API_KEY && !isLocal) {
    logJson('warn', 'email_auth_unavailable', { reason: 'missing_resend_key' });
    return c.json(
      {
        ok: false,
        code: 'EMAIL_AUTH_UNAVAILABLE',
        error: 'Verified email sign-in is temporarily unavailable. Anonymous Max Block queries still work.',
      },
      503
    );
  }

  if (!c.env?.DB) {
    return c.json({ ok: false, code: 'EMAIL_AUTH_UNAVAILABLE', error: 'Database unavailable.' }, 503);
  }

  const authSecret = getAuthSecret(c.env);
  if (!authSecret) {
    logJson('error', 'missing_auth_secret', { route: '/auth/email/request-otp' });
    return c.json({ ok: false, code: 'EMAIL_AUTH_UNAVAILABLE', error: 'Auth configuration unavailable.' }, 503);
  }

  const tsCheck = await verifyTurnstileToken(
    parsed.data.turnstileToken,
    c.env.TURNSTILE_SECRET_KEY,
    {
      remoteIp: ipBucket,
      expectedAction: 'auth_otp_request',
      expectedHostnames: expectedTurnstileHostnames(c),
    }
  );
  if (!tsCheck.ok) {
    return c.json(
      { ok: false, code: 'TURNSTILE_REQUIRED', error: 'Bot verification failed. Please retry.' },
      403
    );
  }

  const email = parsed.data.email.toLowerCase();
  const emailHash = await sha256Hex(`otp:${email}`);
  const code = generateSixDigitOtp();
  const codeHmac = await hmacHex(`${email}:${code}`, authSecret);

  const otpRes = await requestEmailOtp(c.env.DB, {
    emailHash,
    codeHmac,
    cooldownSeconds: 60,
    maxPerHour: 3,
    ttlSeconds: 600,
  });

  if (!otpRes.ok) {
    c.header('Retry-After', String(otpRes.retryAfter));
    return c.json(
      {
        ok: false,
        code: otpRes.code,
        error:
          otpRes.code === 'OTP_COOLDOWN'
            ? `Please wait ${otpRes.retryAfter}s before requesting another code.`
            : 'Hourly verification code limit reached for this email. Try again later.',
        retryAfter: otpRes.retryAfter,
      },
      429
    );
  }

  if (c.env.RESEND_API_KEY) {
    const sent = await sendResendEmail(c.env.RESEND_API_KEY, {
      to: email,
      subject: `${code} is your BLOCKING sign-in code`,
      text: `Your BLOCKING verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
      html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#09090b;margin:0;padding:16px 0"><tr><td align="center"><table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background:#09090b;color:#fafafa;border:1px solid #27272a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif"><tr><td style="padding:28px"><div style="margin:0 0 16px;padding-bottom:14px;border-bottom:1px solid #27272a"><span style="font-size:18px;font-weight:900;letter-spacing:-0.04em;color:#fafafa">BLOCKING</span><span style="color:#ff4d00;font-size:13px;line-height:1;margin-left:2px">&#x25AA;</span><span style="font-family:Menlo,Consolas,monospace;font-size:11px;letter-spacing:2px;color:#a1a1aa;margin-left:10px">VERIFICATION CODE</span></div><p style="font-size:32px;font-weight:800;letter-spacing:8px;font-family:Menlo,Consolas,monospace;margin:8px 0 16px;color:#ff4d00">${code}</p><p style="font-size:14px;color:#d4d4d8;line-height:1.5;margin:0">Enter this 6-digit code in the Max Block unlock dialog to verify your email. Expires in 10 minutes.</p></td></tr></table></td></tr></table>`,
    });
    if (!sent) {
      await rollbackEmailOtp(c.env.DB, emailHash, otpRes.previous);
      return c.json(
        {
          ok: false,
          code: 'EMAIL_AUTH_UNAVAILABLE',
          error: 'Could not deliver verification email right now. Please try again shortly.',
        },
        503
      );
    }
  } else if (isLocal) {
    // Local development ONLY — never echoed in HTTP JSON response
    console.log(`[LOCAL DEV OTP] ${email} -> ${code}`);
  }

  return c.json({ ok: true, cooldownSeconds: 60, expiresInSeconds: 600 });
});

authRoutes.post('/auth/email/verify-otp', async (c) => {
  setNoStore(c);
  const ipBucket = getNormalizedClientIp(c);

  if (!(await checkBurstRateLimit(c, 'otp_verify', ipBucket))) {
    c.header('Retry-After', '60');
    return c.json(
      { ok: false, code: 'RATE_LIMITED', error: 'Too many verification attempts. Wait a minute.', retryAfter: 60 },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = verifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, code: 'INVALID_INPUT', error: 'Enter your email and 6-digit verification code.' },
      400
    );
  }

  if (!c.env?.DB) {
    return c.json({ ok: false, code: 'EMAIL_AUTH_UNAVAILABLE', error: 'Database unavailable.' }, 503);
  }

  const authSecret = getAuthSecret(c.env);
  if (!authSecret) {
    return c.json({ ok: false, code: 'EMAIL_AUTH_UNAVAILABLE', error: 'Auth configuration unavailable.' }, 503);
  }

  const email = parsed.data.email.toLowerCase();
  const emailHash = await sha256Hex(`otp:${email}`);
  const expectedCodeHmac = await hmacHex(`${email}:${parsed.data.code}`, authSecret);

  const check = await verifyEmailOtp(c.env.DB, {
    emailHash,
    expectedCodeHmac,
    maxAttempts: 5,
  });

  if (!check.ok) {
    return c.json(
      {
        ok: false,
        code: 'OTP_INVALID_OR_EXPIRED',
        error:
          check.remainingAttempts && check.remainingAttempts > 0
            ? `Invalid code. ${check.remainingAttempts} attempt(s) remaining.`
            : 'Code expired or too many attempts. Request a new code.',
      },
      401
    );
  }

  const { user, created } = await getOrCreateUserByEmail(c.env.DB, email);
  const sessionId = await createSession(c.env.DB, {
    userId: user.id,
    kind: 'user',
    ttlSeconds: 30 * 24 * 3600,
  });
  const secure = cookieSecureFlag(c);

  setCookie(c, SESSION_COOKIE, sessionId, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: 30 * 24 * 3600,
  });
  setCookie(c, SESSION_HINT_COOKIE, '1', {
    httpOnly: false,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: 30 * 24 * 3600,
  });

  // Send welcome email ONLY on net-new user creation
  if (created && c.env.RESEND_API_KEY) {
    safeWaitUntil(
      c,
      sendResendEmail(c.env.RESEND_API_KEY, {
        to: email,
        subject: 'Welcome to BLOCKING — Signal Unlocked',
        text: 'You now have verified access to Max Block live web verification, 5 daily Deep Research briefs, and the BLOCKING dispatch.',
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#09090b;margin:0;padding:16px 0"><tr><td align="center"><table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background:#09090b;color:#fafafa;border:1px solid #27272a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif"><tr><td style="padding:28px"><div style="margin:0 0 16px;padding-bottom:14px;border-bottom:1px solid #27272a"><span style="font-size:18px;font-weight:900;letter-spacing:-0.04em;color:#fafafa">BLOCKING</span><span style="color:#ff4d00;font-size:13px;line-height:1;margin-left:2px">&#x25AA;</span></div><p style="font-size:14px;color:#e4e4e7;line-height:1.6;margin:0 0 14px">Welcome to <strong>BLOCKING</strong>. Your email is verified and Max Block live web verification + 5 daily Deep Research briefs are unlocked.</p><p style="font-size:13px;font-family:Menlo,Consolas,monospace;color:#a1a1aa;margin:0">Join the community on Telegram: <a href="https://t.me/blocking_net" style="color:#38bdf8;text-decoration:none">@blocking_net</a></p></td></tr></table></td></tr></table>`,
      })
    );
  }

  return c.json({ ok: true, authenticated: true, user });
});

authRoutes.post('/auth/logout', async (c) => {
  setNoStore(c);
  const sessionId = getCookie(c, SESSION_COOKIE);
  if (sessionId && c.env?.DB) {
    await deleteSession(c.env.DB, sessionId);
  }
  const secure = cookieSecureFlag(c);
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure });
  deleteCookie(c, SESSION_HINT_COOKIE, { path: '/', secure });
  return c.json({ ok: true });
});

authRoutes.post('/subscribe', async (c) => {
  setNoStore(c);
  const ipBucket = getNormalizedClientIp(c);
  if (!(await checkBurstRateLimit(c, 'subscribe', ipBucket))) {
    c.header('Retry-After', '60');
    return c.json(
      { ok: false, code: 'RATE_LIMITED', error: 'Too many requests. Please wait a minute.', retryAfter: 60 },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Please provide a valid email address.' }, 400);
  }
  if (!c.env?.DB) {
    return c.json({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'Database unavailable' }, 503);
  }

  if (c.env.TURNSTILE_SECRET_KEY) {
    const tsCheck = await verifyTurnstileToken(
      parsed.data.turnstileToken,
      c.env.TURNSTILE_SECRET_KEY,
      {
        remoteIp: ipBucket,
        expectedAction: 'subscribe',
        expectedHostnames: expectedTurnstileHostnames(c),
      }
    );
    if (!tsCheck.ok) {
      return c.json(
        { ok: false, code: 'TURNSTILE_REQUIRED', error: 'Verification required to subscribe.' },
        403
      );
    }
  }

  await recordSubscriber(c.env.DB, parsed.data.email, parsed.data.source || 'dispatch');
  return c.json({ ok: true, subscribed: true });
});
