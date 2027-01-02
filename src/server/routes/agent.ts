import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { z } from 'zod';
import {
  AllTiersFailedError,
  DomainIrrelevantQueryError,
  PrecheckUnavailableError,
  runDeepResearch,
  streamCompanionResponse,
  type CompanionMode,
} from '../ai/orchestrator';
import { createStageSSEStream } from '../ai/sse';
import {
  findRecentBriefByQuery,
  listUserBriefs,
  saveResearchBrief,
  toPublicBriefDto,
} from '../db/content';
import {
  consumeQuotaAtomic,
  currentUtcDate,
  getTodayQuota,
  refundQuotaBoundedAtomic,
  secondsUntilUtcMidnight,
} from '../db/quotas';
import {
  ANON_COMPANION_DAILY_LIMIT,
  GUEST_COOKIE,
  GUEST_HINT_COOKIE,
  USER_COMPANION_DAILY_LIMIT,
  USER_DAILY_REFUND_LIMIT,
  USER_RESEARCH_DAILY_LIMIT,
  checkBurstRateLimit,
  cookieSecureFlag,
  credentialedCors,
  expectedTurnstileHostnames,
  getNormalizedClientIp,
  logJson,
  requireAuth,
  resolveSessionUser,
  safeWaitUntil,
  setNoStore,
  type AppEnv,
} from '../middleware';
import { isValidGuestCookie } from './auth';
import { signToken, verifyTurnstileToken } from '../security/crypto';

const companionSchema = z.object({
  pageTitle: z.string().min(1).max(200),
  pageUrl: z.string().max(400).optional(),
  pageExcerpt: z.string().max(8000).optional(),
  selectedText: z.string().max(2500).optional(),
  prompt: z.string().max(1000).optional(),
  mode: z.enum(['roast', 'alpha', 'decode', 'eli5', 'ask']).default('alpha'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(2500),
      })
    )
    .max(10)
    .optional(),
  enableWebSearch: z.boolean().optional(),
  turnstileToken: z.string().optional(),
});

const researchSchema = z.object({
  query: z.string().trim().min(3).max(240),
  forceRefresh: z.boolean().optional(),
});

function appendTerminalMetaToStream(
  upstream: ReadableStream<Uint8Array>,
  extraMeta: Record<string, unknown>,
  runAbort: AbortController
): ReadableStream<Uint8Array> {
  const reader = upstream.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let closed = false;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const enqueue = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          closed = true;
        }
      };

      const processLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) {
          if (trimmed) enqueue(`${line}\n`);
          return;
        }
        const raw = trimmed.slice(5).trim();
        try {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          if (parsed.done === true) {
            enqueue(`data: ${JSON.stringify({ ...parsed, ...extraMeta })}\n\n`);
            return;
          }
        } catch {
          // forward raw frame
        }
        enqueue(`data: ${raw}\n\n`);
      };

      try {
        while (!closed) {
          const { value, done } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) processLine(buffer);
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            processLine(line);
          }
        }
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
        await reader.cancel().catch(() => undefined);
      }
    },
    cancel() {
      closed = true;
      runAbort.abort(new Error('Client canceled companion SSE stream'));
      void reader.cancel().catch(() => undefined);
    },
  });
}

export const agentRoutes = new Hono<AppEnv>();

agentRoutes.use('/agent/*', credentialedCors);

agentRoutes.get('/agent/quota', async (c) => {
  setNoStore(c);
  const sess = await resolveSessionUser(c);
  const user = sess?.user ?? null;
  const ipBucket = getNormalizedClientIp(c);
  let companionUsed = 0;
  let researchUsed = 0;

  if (c.env?.DB) {
    const q = await getTodayQuota(c.env.DB, user ? `user:${user.id}` : `anon:${ipBucket}`);
    companionUsed = q.companionUsed;
    researchUsed = q.researchUsed;
  }

  const companionLimit = user ? USER_COMPANION_DAILY_LIMIT : ANON_COMPANION_DAILY_LIMIT;
  const researchLimit = user ? USER_RESEARCH_DAILY_LIMIT : 0;

  return c.json({
    ok: true,
    authenticated: Boolean(user),
    companionUsed,
    companionLimit,
    companionRemaining: Math.max(0, companionLimit - companionUsed),
    researchUsed,
    researchLimit,
    researchRemaining: Math.max(0, researchLimit - researchUsed),
  });
});

agentRoutes.get('/agent/my-briefs', requireAuth, async (c) => {
  const user = c.get('user');
  if (!user || !c.env?.DB) {
    return c.json({ ok: true, briefs: [] });
  }
  const briefs = (await listUserBriefs(c.env.DB, user.id, 25)).map(toPublicBriefDto);
  return c.json({ ok: true, count: briefs.length, briefs });
});

agentRoutes.post('/agent/companion', async (c) => {
  setNoStore(c);
  const ipBucket = getNormalizedClientIp(c);
  const sess = await resolveSessionUser(c);
  const user = sess?.user ?? null;

  const rateKey = user ? `user:${user.id}` : ipBucket;
  if (!(await checkBurstRateLimit(c, 'companion', rateKey))) {
    c.header('Retry-After', '60');
    return c.json(
      {
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Rate limit reached — please wait a few seconds before sending another prompt.',
        retryAfter: 60,
      },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = companionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Invalid companion request' }, 400);
  }

  const secure = cookieSecureFlag(c);
  // Mandatory Turnstile Guest Pass for anonymous callers when TURNSTILE_SECRET_KEY is configured
  if (!user && c.env?.TURNSTILE_SECRET_KEY) {
    const hasGuestPass = await isValidGuestCookie(c, c.env, ipBucket);
    if (!hasGuestPass) {
      if (!parsed.data.turnstileToken) {
        return c.json(
          {
            ok: false,
            code: 'TURNSTILE_REQUIRED',
            error: 'Human verification required before running anonymous Max Block queries.',
          },
          403
        );
      }
      const tsCheck = await verifyTurnstileToken(
        parsed.data.turnstileToken,
        c.env.TURNSTILE_SECRET_KEY,
        {
          remoteIp: ipBucket,
          expectedAction: 'companion_guest',
          expectedHostnames: expectedTurnstileHostnames(c),
        }
      );
      if (!tsCheck.ok) {
        return c.json(
          {
            ok: false,
            code: 'TURNSTILE_REQUIRED',
            error: 'Human verification failed. Please retry.',
          },
          403
        );
      }
      if (c.env.AUTH_SECRET && c.env.AUTH_SECRET.trim().length >= 8) {
        const guestToken = await signToken(`guest|${currentUtcDate()}|${ipBucket}`, c.env.AUTH_SECRET);
        setCookie(c, GUEST_COOKIE, guestToken, {
          httpOnly: true,
          secure,
          sameSite: 'Lax',
          path: '/',
          maxAge: 24 * 3600,
        });
        setCookie(c, GUEST_HINT_COOKIE, '1', {
          httpOnly: false,
          secure,
          sameSite: 'Lax',
          path: '/',
          maxAge: 24 * 3600,
        });
      }
    }
  }

  const limit = user ? USER_COMPANION_DAILY_LIMIT : ANON_COMPANION_DAILY_LIMIT;
  let reservation: { identifierHash: string; dateUtc: string; remaining: number } | null = null;
  let remaining = limit;

  if (c.env?.DB) {
    const ident = user ? `user:${user.id}` : `anon:${ipBucket}`;
    const quota = await consumeQuotaAtomic(c.env.DB, ident, 'companion', limit);
    if (!quota.allowed) {
      const retryAfter = secondsUntilUtcMidnight();
      c.header('Retry-After', String(retryAfter));
      return c.json(
        {
          ok: false,
          code: user ? 'USER_LIMIT' : 'QUOTA_EXCEEDED',
          error: user
            ? `Daily verified companion quota (${USER_COMPANION_DAILY_LIMIT}) reached. Resets at 00:00 UTC.`
            : 'Free daily allowance (3/3) reached. Verify your email with a 6-digit code to unlock 60/day + live web search.',
          remaining: 0,
          retryAfter,
        },
        429
      );
    }
    remaining = quota.remaining;
    reservation = {
      identifierHash: quota.identifierHash,
      dateUtc: quota.dateUtc,
      remaining: quota.remaining,
    };
  }

  const runAbort = new AbortController();
  const onReqAbort = () => runAbort.abort(c.req.raw.signal.reason);
  if (c.req.raw.signal.aborted) {
    runAbort.abort(c.req.raw.signal.reason);
  } else {
    c.req.raw.signal.addEventListener('abort', onReqAbort, { once: true });
  }

  const webSearchRequested = Boolean(user && parsed.data.enableWebSearch);

  let streamed: Awaited<ReturnType<typeof streamCompanionResponse>>;
  try {
    streamed = await streamCompanionResponse(c.env, {
      pageTitle: parsed.data.pageTitle,
      pageUrl: parsed.data.pageUrl || 'https://blocking.net/',
      pageExcerpt: parsed.data.pageExcerpt || '',
      selectedText: parsed.data.selectedText,
      prompt: parsed.data.prompt,
      mode: parsed.data.mode as CompanionMode,
      history: parsed.data.history,
      enableWebSearch: webSearchRequested,
      signal: runAbort.signal,
      waitUntil: (p) => safeWaitUntil(c, p),
    });
  } catch (err) {
    c.req.raw.signal.removeEventListener('abort', onReqAbort);
    const isAbort = runAbort.signal.aborted;
    let refunded = false;
    let nextRemaining = remaining;

    if (!isAbort && reservation && c.env?.DB) {
      const refPromise = refundQuotaBoundedAtomic(
        c.env.DB,
        reservation.identifierHash,
        'companion',
        USER_DAILY_REFUND_LIMIT,
        reservation.dateUtc
      );
      safeWaitUntil(c, refPromise);
      const ref = await refPromise;
      refunded = ref.refunded;
      if (refunded) nextRemaining = Math.min(limit, remaining + 1);
    }

    logJson('error', 'companion_upstream_failed', {
      isAbort,
      refunded,
      message: err instanceof Error ? err.message : String(err),
    });

    if (isAbort) {
      return new Response(
        JSON.stringify({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'Request canceled.', refunded: false, remaining: nextRemaining }),
        { status: 499, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    const status = err instanceof AllTiersFailedError ? 503 : 502;
    return c.json(
      {
        ok: false,
        code: 'UPSTREAM_UNAVAILABLE',
        error: refunded
          ? 'All AI tiers are temporarily unavailable. Your query slot was refunded — please retry.'
          : 'All AI tiers are temporarily unavailable. Please retry in a moment.',
        refunded,
        remaining: nextRemaining,
      },
      status
    );
  }

  const wrappedStream = appendTerminalMetaToStream(
    streamed.stream,
    {
      followUps: streamed.followUps,
      remaining,
      webSearchUsed: streamed.webSearchUsed,
      webSearchRequested,
      provider: streamed.provider,
      model: streamed.model,
      tier: streamed.tier,
    },
    runAbort
  );

  c.header('content-type', 'text/event-stream; charset=utf-8');
  c.header('cache-control', 'no-cache, no-transform');
  c.header('connection', 'keep-alive');
  c.header('x-blocking-provider', streamed.provider);
  c.header('x-blocking-tier', streamed.tier);
  c.header('x-blocking-remaining', String(remaining));
  return c.body(wrappedStream, 200);
});

agentRoutes.post('/agent/research', requireAuth, async (c) => {
  const user = c.get('user');
  const ipBucket = c.get('clientIp');
  if (!user) {
    return c.json({ ok: false, code: 'UNAUTHORIZED', error: 'Sign in required' }, 401);
  }

  const [userAllowed, ipAllowed] = await Promise.all([
    checkBurstRateLimit(c, 'research_user', user.id),
    checkBurstRateLimit(c, 'research_ip', ipBucket),
  ]);
  if (!userAllowed || !ipAllowed) {
    c.header('Retry-After', '60');
    return c.json(
      { ok: false, code: 'RATE_LIMITED', error: 'Rate limit reached — wait a minute before launching another brief.', retryAfter: 60 },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = researchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Enter a research query (3–240 chars).' }, 400);
  }
  if (!c.env?.DB) {
    return c.json({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'Database unavailable' }, 503);
  }

  const wantsSSE =
    c.req.header('accept')?.includes('text/event-stream') || c.req.query('stream') === '1';

  const runAbort = new AbortController();
  const onReqAbort = () => runAbort.abort(c.req.raw.signal.reason);
  if (c.req.raw.signal.aborted) {
    runAbort.abort(c.req.raw.signal.reason);
  } else {
    c.req.raw.signal.addEventListener('abort', onReqAbort, { once: true });
  }

  const executePipeline = async (
    emit: (stage: string, extra?: Record<string, unknown>) => void
  ): Promise<{ status: number; payload: Record<string, unknown> }> => {
    emit('cache_check', { message: 'Checking 6-hour research cache...' });

    if (!parsed.data.forceRefresh) {
      const cached = await findRecentBriefByQuery(c.env.DB, parsed.data.query, 6, user.id);
      if (cached) {
        const q = await getTodayQuota(c.env.DB, `user:${user.id}`);
        const remaining = Math.max(0, USER_RESEARCH_DAILY_LIMIT - q.researchUsed);
        const dto = toPublicBriefDto(cached);
        emit('done', { brief: dto, cached: true, remaining });
        return { status: 200, payload: { ok: true, brief: dto, cached: true, remaining } };
      }
    }

    const quota = await consumeQuotaAtomic(
      c.env.DB,
      `user:${user.id}`,
      'research',
      USER_RESEARCH_DAILY_LIMIT
    );
    if (!quota.allowed) {
      const retryAfter = secondsUntilUtcMidnight();
      const errMsg = `Daily Deep Research limit (${USER_RESEARCH_DAILY_LIMIT}/day) reached. Resets at 00:00 UTC.`;
      emit('error', { code: 'RESEARCH_LIMIT', error: errMsg, remaining: 0, refunded: false });
      return {
        status: 429,
        payload: { ok: false, code: 'RESEARCH_LIMIT', error: errMsg, remaining: 0, retryAfter },
      };
    }

    emit('reserved', {
      message: `Brief slot reserved (${quota.remaining}/${USER_RESEARCH_DAILY_LIMIT} left today).`,
      remaining: quota.remaining,
    });

    let synthesisDispatched = false;
    const maybeRefund = async (): Promise<{ refunded: boolean; remaining: number }> => {
      const refPromise = refundQuotaBoundedAtomic(
        c.env.DB,
        quota.identifierHash,
        'research',
        USER_DAILY_REFUND_LIMIT,
        quota.dateUtc
      );
      safeWaitUntil(c, refPromise);
      const ref = await refPromise;
      return {
        refunded: ref.refunded,
        remaining: ref.refunded
          ? Math.min(USER_RESEARCH_DAILY_LIMIT, quota.remaining + 1)
          : quota.remaining,
      };
    };

    try {
      const result = await runDeepResearch(c.env, parsed.data.query, {
        onStage: (stage, message) => emit(stage, { message }),
        onSynthesisDispatched: () => {
          synthesisDispatched = true;
        },
        signal: runAbort.signal,
        waitUntil: (p) => safeWaitUntil(c, p),
      });

      if (runAbort.signal.aborted) {
        // Client canceled AFTER synthesis was dispatched -> do NOT save partial/unwanted brief, do NOT refund
        return {
          status: 499,
          payload: { ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'Research canceled.', refunded: false, remaining: quota.remaining },
        };
      }

      emit('persisting', { message: 'Publishing permanent shareable brief URL...' });
      const saved = await saveResearchBrief(c.env.DB, {
        query: parsed.data.query,
        topicTag: result.topicTag,
        verdictBadge: result.verdictBadge,
        summaryMd: result.summaryMd,
        xSentimentScore: result.xSentimentScore,
        keyRisks: result.keyRisks,
        telemetry: result.telemetry,
        isPublic: true,
        isListed: false,
        authorUserId: user.id,
      });

      const dto = toPublicBriefDto(saved);
      emit('done', { brief: dto, cached: false, remaining: quota.remaining });
      return {
        status: 200,
        payload: { ok: true, brief: dto, cached: false, remaining: quota.remaining },
      };
    } catch (err) {
      const isAbort = runAbort.signal.aborted;
      if (err instanceof DomainIrrelevantQueryError) {
        const ref = await maybeRefund();
        emit('error', {
          code: 'DOMAIN_IRRELEVANT',
          error: err.message,
          refunded: ref.refunded,
          remaining: ref.remaining,
        });
        return {
          status: 422,
          payload: {
            ok: false,
            code: 'DOMAIN_IRRELEVANT',
            error: err.message,
            refunded: ref.refunded,
            remaining: ref.remaining,
          },
        };
      }

      if (err instanceof PrecheckUnavailableError) {
        const ref = await maybeRefund();
        emit('error', {
          code: 'PRECHECK_UNAVAILABLE',
          error: err.message,
          refunded: ref.refunded,
          remaining: ref.remaining,
        });
        return {
          status: 503,
          payload: {
            ok: false,
            code: 'PRECHECK_UNAVAILABLE',
            error: err.message,
            refunded: ref.refunded,
            remaining: ref.remaining,
          },
        };
      }

      // Refund ONLY if NOT a post-synthesis client abort (prevents free-brief abort exploits!)
      const shouldRefund = !isAbort || !synthesisDispatched;
      const ref = shouldRefund
        ? await maybeRefund()
        : { refunded: false, remaining: quota.remaining };

      const msg = isAbort
        ? synthesisDispatched
          ? 'Research canceled after synthesis started. Daily slot remains used.'
          : 'Research canceled before synthesis. Daily slot refunded.'
        : err instanceof Error
          ? err.message
          : 'Research pipeline failed';

      logJson(isAbort ? 'info' : 'error', 'research_pipeline_failed', {
        isAbort,
        synthesisDispatched,
        refunded: ref.refunded,
        message: msg,
      });

      emit('error', {
        code: 'UPSTREAM_UNAVAILABLE',
        error: msg,
        refunded: ref.refunded,
        remaining: ref.remaining,
      });
      return {
        status: isAbort ? 499 : 503,
        payload: {
          ok: false,
          code: 'UPSTREAM_UNAVAILABLE',
          error: msg,
          refunded: ref.refunded,
          remaining: ref.remaining,
        },
      };
    } finally {
      c.req.raw.signal.removeEventListener('abort', onReqAbort);
    }
  };

  if (wantsSSE) {
    const stream = createStageSSEStream(
      runAbort,
      async (emit) => {
        await executePipeline((stage, extra) => emit({ stage, ...(extra ?? {}) }));
      },
      { waitUntil: (p) => safeWaitUntil(c, p) }
    );
    c.header('content-type', 'text/event-stream; charset=utf-8');
    c.header('cache-control', 'no-cache, no-transform');
    c.header('connection', 'keep-alive');
    return c.body(stream, 200);
  }

  const out = await executePipeline(() => undefined);
  if (out.status === 499) {
    return new Response(JSON.stringify(out.payload), {
      status: 499,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }
  return c.json(out.payload, out.status as 200 | 400 | 422 | 429 | 503);
});
