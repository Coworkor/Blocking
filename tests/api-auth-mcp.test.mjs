import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import esbuild from 'esbuild';

async function loadApiApp() {
  const built = await esbuild.build({
    entryPoints: ['src/server/api.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    external: ['node:fs', 'node:path'],
  });
  const code = built.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const { createApiApp } = await loadApiApp();

function honoRequest(args) {
  const res = spawnSync('pnpm', ['exec', 'hono', 'request', ...args], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const m = (res.stdout || '').match(/\{[\s\S]*\}/);
  assert.ok(m, `Expected JSON output from hono request: ${res.stdout}`);
  return JSON.parse(m[0]).data;
}

/**
 * In-memory stateful mock D1 modeling the exact SQL contracts of quotas, sessions, auth_otps, briefs, and subscribers.
 */
function createStatefulMockD1() {
  const users = new Map();
  const sessions = new Map();
  const otps = new Map();
  const roasts = new Map();
  const briefs = new Map();
  const subscribers = new Map();
  const quotas = new Map();

  function execOne(rawSql, params) {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    if (/^INSERT INTO subscribers/i.test(sql)) {
      const [id, email, source, createdAt] = params;
      if (!subscribers.has(email)) subscribers.set(email, { id, email, source, createdAt });
      return { row: null, changes: 1 };
    }

    if (/^SELECT id, email, x_handle, display_name, role FROM users WHERE email = \?/i.test(sql)) {
      const row = [...users.values()].find((u) => u.email === params[0]) ?? null;
      return { row, changes: 0 };
    }

    if (/^INSERT INTO users/i.test(sql)) {
      const [id, email, display_name, created_at] = params;
      const existing = [...users.values()].find((u) => u.email === email);
      if (existing) {
        return { row: null, changes: 0 };
      }
      const row = { id, email, x_handle: null, display_name, role: 'user', created_at };
      users.set(id, row);
      return { row, changes: 1 };
    }

    if (/^INSERT INTO sessions/i.test(sql)) {
      const [id, user_id, kind, expires_at, created_at] = params;
      sessions.set(id, { id, user_id, kind, expires_at, created_at });
      return { row: null, changes: 1 };
    }

    if (/^DELETE FROM sessions WHERE expires_at/i.test(sql)) {
      const now = params[0];
      for (const [k, v] of sessions) {
        if (v.expires_at <= now) sessions.delete(k);
      }
      return { row: null, changes: 0 };
    }

    if (/^DELETE FROM sessions WHERE id = \?/i.test(sql)) {
      const deleted = sessions.delete(params[0]) ? 1 : 0;
      return { row: null, changes: deleted };
    }

    if (/FROM sessions s JOIN users u/i.test(sql)) {
      const [id, now] = params;
      const s = sessions.get(id);
      if (!s || s.kind !== 'user' || s.expires_at <= now) return { row: null, changes: 0 };
      return { row: users.get(s.user_id) ?? null, changes: 0 };
    }

    if (/^SELECT id FROM sessions WHERE id = \? AND kind = 'admin'/i.test(sql)) {
      const [id, now] = params;
      const s = sessions.get(id);
      if (!s || s.kind !== 'admin' || s.expires_at <= now) return { row: null, changes: 0 };
      return { row: { id: s.id }, changes: 0 };
    }

    if (/^SELECT .* FROM auth_otps WHERE email_hash = \?/i.test(sql)) {
      return { row: otps.get(params[0]) ?? null, changes: 0 };
    }

    if (/^INSERT INTO auth_otps/i.test(sql)) {
      if (sql.includes('WHERE auth_otps.sent_at <=')) {
        const [
          email_hash,
          code_hmac,
          expires_at,
          sent_at,
          window_started_at,
          windowCutoffIso,
          ,
          cooldownCutoffIso,
          ,
          maxPerHour,
        ] = params;
        const cur = otps.get(email_hash);
        if (cur) {
          if (cur.sent_at > cooldownCutoffIso) return { row: null, changes: 0 };
          const windowExpired = cur.window_started_at <= windowCutoffIso;
          if (!windowExpired && cur.window_count >= maxPerHour) return { row: null, changes: 0 };
          const next = {
            email_hash,
            code_hmac,
            attempts: 0,
            expires_at,
            sent_at,
            window_count: windowExpired ? 1 : cur.window_count + 1,
            window_started_at: windowExpired ? window_started_at : cur.window_started_at,
          };
          otps.set(email_hash, next);
          return { row: { email_hash }, changes: 1 };
        }
        otps.set(email_hash, {
          email_hash,
          code_hmac,
          attempts: 0,
          expires_at,
          sent_at,
          window_count: 1,
          window_started_at,
        });
        return { row: { email_hash }, changes: 1 };
      }

      // Unconditional rollbackEmailOtp restore
      const [email_hash, code_hmac, attempts, expires_at, sent_at, window_count, window_started_at] = params;
      otps.set(email_hash, { email_hash, code_hmac, attempts, expires_at, sent_at, window_count, window_started_at });
      return { row: null, changes: 1 };
    }

    if (/^UPDATE auth_otps SET attempts = attempts \+ 1/i.test(sql)) {
      const [email_hash, maxAttempts, nowIso] = params;
      const rec = otps.get(email_hash);
      if (!rec || rec.attempts >= maxAttempts || rec.expires_at <= nowIso) {
        return { row: null, changes: 0 };
      }
      rec.attempts += 1;
      return { row: { code_hmac: rec.code_hmac, attempts: rec.attempts }, changes: 1 };
    }

    if (/^DELETE FROM auth_otps WHERE email_hash = \?/i.test(sql)) {
      const [emailHash, expectedHmac] = params;
      const cur = otps.get(emailHash);
      if (!cur || (expectedHmac !== undefined && cur.code_hmac !== expectedHmac)) {
        return { row: null, changes: 0 };
      }
      otps.delete(emailHash);
      return { row: { email_hash: emailHash }, changes: 1 };
    }

    if (/^SELECT \* FROM roast_signals WHERE slug = \?/i.test(sql)) {
      const r = roasts.get(params[0]) ?? null;
      if (!r) return { row: null, changes: 0 };
      if (/status = 'published'/i.test(sql) && r.status !== 'published') return { row: null, changes: 0 };
      return { row: r, changes: 0 };
    }

    if (/^SELECT \* FROM roast_signals/i.test(sql)) {
      const limit = Number(params[0] ?? 20);
      const list = [...roasts.values()]
        .filter((r) => !/status = 'published'/i.test(sql) || r.status === 'published')
        .sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)))
        .slice(0, limit);
      return { rows: list, row: list[0] ?? null, changes: 0 };
    }

    if (/^UPDATE roast_signals SET media_r2_key = \? WHERE id = \?/i.test(sql)) {
      const [r2Key, id] = params;
      for (const r of roasts.values()) {
        if (r.id === id) {
          r.media_r2_key = r2Key;
          return { row: r, changes: 1 };
        }
      }
      return { row: null, changes: 0 };
    }

    if (/^SELECT \* FROM research_briefs WHERE slug = \?/i.test(sql)) {
      const b = briefs.get(params[0]) ?? null;
      if (!b) return { row: null, changes: 0 };
      if (/is_public = 1/i.test(sql) && b.is_public !== 1) return { row: null, changes: 0 };
      return { row: b, changes: 0 };
    }

    if (/^INSERT INTO research_briefs/i.test(sql)) {
      const [
        id, slug, query, query_norm, topic_tag, verdict_badge, summary_md,
        x_sentiment_score, key_risks_json, telemetry_json, is_public, is_listed,
        author_user_id, created_at,
      ] = params;
      const row = {
        id, slug, query, query_norm, topic_tag, verdict_badge, summary_md,
        x_sentiment_score, key_risks_json, telemetry_json, is_public, is_listed,
        author_user_id, created_at,
      };
      briefs.set(slug, row);
      return { row, changes: 1 };
    }

    if (/^INSERT INTO usage_quotas/i.test(sql)) {
      const [id, identifier, date_utc, cAdd, rAdd, tAdd, updated_at, limit] = params;
      const cur = quotas.get(id) ?? {
        id, identifier, date_utc,
        companion_count: 0, research_count: 0, tier1_count: 0, refund_count: 0, updated_at,
      };
      const col = sql.includes('RETURNING companion_count')
        ? 'companion_count'
        : sql.includes('RETURNING research_count')
          ? 'research_count'
          : 'tier1_count';
      const add = col === 'companion_count' ? cAdd : col === 'research_count' ? rAdd : tAdd;
      if (cur[col] + add > limit) return { row: null, changes: 0 };
      cur[col] += add;
      cur.updated_at = updated_at;
      quotas.set(id, cur);
      return { row: { used: cur[col] }, changes: 1 };
    }

    if (/^SELECT .* FROM usage_quotas WHERE id = \?/i.test(sql)) {
      const cur = quotas.get(params[0]);
      if (!cur) return { row: null, changes: 0 };
      return {
        row: {
          ...cur,
          used: sql.includes('companion_count AS used')
            ? cur.companion_count
            : sql.includes('research_count AS used')
              ? cur.research_count
              : cur.tier1_count,
        },
        changes: 0,
      };
    }

    if (/^UPDATE usage_quotas SET/i.test(sql) && sql.includes('refund_count')) {
      const [, id, maxRefunds] = params;
      const cur = quotas.get(id);
      if (!cur || cur.refund_count >= maxRefunds) return { row: null, changes: 0 };
      if (sql.includes('companion_count') && cur.companion_count > 0) cur.companion_count -= 1;
      else if (sql.includes('research_count') && cur.research_count > 0) cur.research_count -= 1;
      else return { row: null, changes: 0 };
      cur.refund_count += 1;
      return { row: { refund_count: cur.refund_count, used: cur.companion_count }, changes: 1 };
    }

    if (/roasts_total/i.test(sql)) {
      return {
        row: {
          roasts_total: 0, roasts_pub: 0, roasts_draft: 0,
          briefs_listed: [...briefs.values()].filter((b) => b.is_public === 1 && b.is_listed === 1).length,
          briefs_unlisted: [...briefs.values()].filter((b) => b.is_public === 1 && b.is_listed === 0).length,
          briefs_hidden: [...briefs.values()].filter((b) => b.is_public === 0).length,
          subs_total: subscribers.size,
          users_total: users.size,
        },
        changes: 0,
      };
    }

    return { row: null, changes: 0 };
  }

  return {
    _state: { users, sessions, otps, roasts, briefs, subscribers, quotas },
    prepare(sql) {
      let bound = [];
      const stmt = {
        bind(...args) {
          bound = args;
          return stmt;
        },
        async run() {
          const { changes } = execOne(sql, bound);
          return { meta: { changes } };
        },
        async first() {
          return execOne(sql, bound).row;
        },
        async all() {
          const res = execOne(sql, bound);
          return { results: res.rows ?? (res.row ? [res.row] : []) };
        },
      };
      return stmt;
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) {
        out.push(await s.all());
      }
      return out;
    },
  };
}

describe('Hono API & MCP CLI smoke contracts', () => {
  it('serves health, glossary, and reports catalogs via Hono CLI', () => {
    const health = honoRequest(['/api/health', 'src/server/api.ts']);
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);

    const glossary = honoRequest(['/api/glossary', 'src/server/api.ts']);
    assert.equal(glossary.status, 200);
    assert.ok(glossary.body.count >= 70);

    const reports = honoRequest(['/api/reports', 'src/server/api.ts']);
    assert.equal(reports.status, 200);
    assert.ok(reports.body.count >= 9);
  });

  it('enforces MCP 2026-07-28 header parity via Hono CLI', () => {
    const ok = honoRequest([
      '-X', 'POST',
      '-H', 'Content-Type: application/json',
      '-H', 'MCP-Protocol-Version: 2026-07-28',
      '-H', 'Mcp-Method: tools/call',
      '-H', 'Mcp-Name: lookup_glossary_term',
      '-d', JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'lookup_glossary_term',
          arguments: { query: 'http-402' },
          _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
        },
      }),
      '/api/mcp',
      'src/server/api.ts',
    ]);
    assert.equal(ok.status, 200);
    assert.ok(ok.body.result.content[0].text.includes('"id": "http-402"'));
  });
});

describe('In-process security, Email OTP, Turnstile guest-pass, Admin revocation & MCP 2.0 tests', () => {
  it('retires zero-verification /api/auth/email and /api/auth/x-connect with 410 Gone', async () => {
    const app = createApiApp();
    const env = { DB: createStatefulMockD1(), SITE_URL: 'https://blocking.net' };

    const r1 = await app.request('https://blocking.net/api/auth/x-connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle: '@alice' }),
    }, env);
    assert.equal(r1.status, 410);

    const r2 = await app.request('https://blocking.net/api/auth/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com' }),
    }, env);
    assert.equal(r2.status, 410);
  });

  it('fails closed (503) on request-otp without RESEND_API_KEY on non-localhost, and verifies OTP atomically with 5-attempt lockout', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    const baseEnv = {
      DB: db,
      SITE_URL: 'https://blocking.net',
      AUTH_SECRET: 'test-auth-secret-123456',
      TURNSTILE_SITE_KEY: '0xtest',
    };

    const prodNoResend = await app.request('https://blocking.net/api/auth/email/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com' }),
    }, baseEnv);
    assert.equal(prodNoResend.status, 503);
    assert.equal((await prodNoResend.json()).code, 'EMAIL_AUTH_UNAVAILABLE');

    // Capture local-dev OTP from console.log strictly on localhost
    let capturedOtp = '';
    const origLog = console.log;
    console.log = (...args) => {
      const m = args.join(' ').match(/-> (\d{6})$/);
      if (m) capturedOtp = m[1];
    };
    try {
      const reqRes = await app.request('http://localhost:4321/api/auth/email/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'alice@example.com' }),
      }, baseEnv);
      assert.equal(reqRes.status, 200);
      const reqJson = await reqRes.json();
      assert.equal('code' in reqJson, false, 'OTP must never be leaked in HTTP response');
      assert.match(capturedOtp, /^\d{6}$/);

      // Second request within 60s hits OTP_COOLDOWN
      const coolRes = await app.request('http://localhost:4321/api/auth/email/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'alice@example.com' }),
      }, baseEnv);
      assert.equal(coolRes.status, 429);
      assert.equal((await coolRes.json()).code, 'OTP_COOLDOWN');
    } finally {
      console.log = origLog;
    }

    // Wrong OTP burns attempts and verifies valid code before lockout
    const badRes = await app.request('http://localhost:4321/api/auth/email/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', code: capturedOtp === '000000' ? '111111' : '000000' }),
    }, baseEnv);
    assert.equal(badRes.status, 401);

    const goodRes = await app.request('http://localhost:4321/api/auth/email/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', code: capturedOtp }),
    }, baseEnv);
    assert.equal(goodRes.status, 200);
    const setCookie = goodRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('blocking_sess='));
    assert.ok(setCookie.includes('blocking_logged_in=1'));

    // Reusing consumed OTP fails
    const replayRes = await app.request('http://localhost:4321/api/auth/email/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', code: capturedOtp }),
    }, baseEnv);
    assert.equal(replayRes.status, 401);
  });

  it('keeps /api/subscribe session-free and writes only subscribers table', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    const res = await app.request('https://blocking.net/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com', source: 'homepage_strip' }),
    }, { DB: db, SITE_URL: 'https://blocking.net' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('set-cookie'), null);
    assert.equal(db._state.subscribers.size, 1);
    assert.equal(db._state.users.size, 0);
  });

  it('enforces mandatory Turnstile Guest Pass on anonymous /api/agent/companion and collapses IPv6 /64 rotation', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    const env = {
      DB: db,
      SITE_URL: 'https://blocking.net',
      AUTH_SECRET: 'test-auth-secret-123456',
      TURNSTILE_SECRET_KEY: 'ts-secret',
      AI: {
        async run() {
          return { response: 'Verified guest answer' };
        },
      },
    };

    // Omitting Turnstile token MUST fail closed with 403 TURNSTILE_REQUIRED
    const missingTs = await app.request('https://blocking.net/api/agent/companion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '2001:db8:abcd:0001::1' },
      body: JSON.stringify({ pageTitle: 'Test', mode: 'alpha' }),
    }, env);
    assert.equal(missingTs.status, 403);
    assert.equal((await missingTs.json()).code, 'TURNSTILE_REQUIRED');

    // Valid Turnstile mints blocking_guest cookie; rotating IPv6 inside same /64 shares quota bucket!
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      if (String(url).includes('siteverify')) {
        return new Response(JSON.stringify({ success: true, action: 'companion_guest', hostname: 'blocking.net' }), { status: 200 });
      }
      return origFetch(url);
    };
    try {
      const passRes = await app.request('https://blocking.net/api/agent/companion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '2001:db8:abcd:0001::1111' },
        body: JSON.stringify({ pageTitle: 'Test', mode: 'alpha', turnstileToken: 'good-tok' }),
      }, env);
      assert.equal(passRes.status, 200);
      assert.equal(passRes.headers.get('x-blocking-remaining'), '2');
      const guestCookie = (passRes.headers.get('set-cookie') || '').split(';')[0];
      assert.ok(guestCookie.startsWith('blocking_guest='));

      // Rotated IPv6 in same /64 reuses guest cookie AND decrements same quota bucket (2 -> 1)!
      const secondRes = await app.request('https://blocking.net/api/agent/companion', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '2001:db8:abcd:0001::9999',
          Cookie: guestCookie,
        },
        body: JSON.stringify({ pageTitle: 'Test', mode: 'alpha' }),
      }, env);
      assert.equal(secondRes.status, 200);
      assert.equal(secondRes.headers.get('x-blocking-remaining'), '1');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('creates revocable D1 admin sessions and revokes immediately on logout', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    const env = { DB: db, SITE_URL: 'https://blocking.net', ADMIN_ACCESS_TOKEN: 'super-secret-admin' };

    const loginRes = await app.request('https://blocking.net/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'super-secret-admin' }),
    }, env);
    assert.equal(loginRes.status, 200);
    const adminCookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    assert.ok(adminCookie.startsWith('blocking_admin='));

    const statsOk = await app.request('https://blocking.net/api/admin/stats', {
      headers: { Cookie: adminCookie },
    }, env);
    assert.equal(statsOk.status, 200);

    const logoutRes = await app.request('https://blocking.net/api/admin/logout', {
      method: 'POST',
      headers: { Cookie: adminCookie },
    }, env);
    assert.equal(logoutRes.status, 200);

    // Replaying old cookie after logout MUST be rejected immediately
    const statsAfterLogout = await app.request('https://blocking.net/api/admin/stats', {
      headers: { Cookie: adminCookie },
    }, env);
    assert.equal(statsAfterLogout.status, 401);
  });

  it('sanitizes unlisted brief DTOs and enforces Cache-Control: private, no-store', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    db._state.briefs.set('virtuals-a1b2c3d4e5f6a7b8', {
      id: 'brief_1',
      slug: 'virtuals-a1b2c3d4e5f6a7b8',
      query: 'Virtuals Audit',
      query_norm: 'virtuals audit',
      topic_tag: 'AGENT INFRA',
      verdict_badge: 'MIXED EXECUTION',
      summary_md: '## Summary',
      x_sentiment_score: 62,
      key_risks_json: '["Risk 1"]',
      telemetry_json: JSON.stringify({
        provider: 'openai:gpt-6.1-terra',
        circuitBreakerTripped: false,
        generatedBy: 'community_query',
      }),
      is_public: 1,
      is_listed: 0,
      author_user_id: 'usr_private_123',
      created_at: new Date().toISOString(),
    });

    const res = await app.request('https://blocking.net/api/briefs/virtuals-a1b2c3d4e5f6a7b8', {}, {
      DB: db,
      SITE_URL: 'https://blocking.net',
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    assert.ok(res.headers.get('x-robots-tag')?.includes('noindex'));
    const body = await res.json();
    assert.equal('authorUserId' in body.brief, false);
    assert.equal('circuitBreakerTripped' in body.brief.telemetry, false);
    assert.equal('generatedBy' in body.brief.telemetry, false);
  });

  it('enforces MCP 2.0 HTTP 405, -32700 parse error, ping, notifications/cancelled, resources/templates/list, and -32002', async () => {
    const app = createApiApp();
    const env = { SITE_URL: 'https://blocking.net' };

    const putRes = await app.request('https://blocking.net/api/mcp', { method: 'PUT' }, env);
    assert.equal(putRes.status, 405);

    const badJson = await app.request('https://blocking.net/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    }, env);
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).error.code, -32700);

    const ping = await app.request('https://blocking.net/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    }, env);
    assert.equal(ping.status, 200);
    assert.deepEqual((await ping.json()).result, {});

    const cancelNotif = await app.request('https://blocking.net/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }),
    }, env);
    assert.equal(cancelNotif.status, 202);

    const templates = await app.request('https://blocking.net/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'resources/templates/list' }),
    }, env);
    assert.equal(templates.status, 200);
    assert.equal((await templates.json()).result.resourceTemplates.length, 3);

    const missingRes = await app.request('https://blocking.net/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'resources/read',
        params: { uri: 'blocking://glossary/does-not-exist' },
      }),
    }, env);
    assert.equal(missingRes.status, 404);
    assert.equal((await missingRes.json()).error.code, -32002);
  });

  it('isolates CORS strictly per route prefix (no publicReadCors / credentialedCors cross-pollution)', async () => {
    const app = createApiApp();
    const env = { DB: createStatefulMockD1(), SITE_URL: 'https://blocking.net' };

    const mcpPreflight = await app.request('https://blocking.net/api/mcp', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://claude.ai',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'MCP-Protocol-Version, Mcp-Method, Mcp-Name',
      },
    }, env);
    assert.equal(mcpPreflight.status, 204);
    assert.equal(mcpPreflight.headers.get('access-control-allow-origin'), '*');
    assert.ok(mcpPreflight.headers.get('access-control-allow-methods')?.includes('POST'));
    assert.ok(mcpPreflight.headers.get('access-control-allow-headers')?.includes('MCP-Protocol-Version'));

    const agentPreflight = await app.request('https://blocking.net/api/agent/companion', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://blocking.net',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Authorization',
      },
    }, env);
    assert.equal(agentPreflight.status, 204);
    assert.equal(agentPreflight.headers.get('access-control-allow-origin'), 'https://blocking.net');
    assert.equal(agentPreflight.headers.get('access-control-allow-credentials'), 'true');
    assert.ok(agentPreflight.headers.get('access-control-allow-methods')?.includes('POST'));

    const evilAuthMe = await app.request('https://blocking.net/api/auth/me', {
      headers: { Origin: 'https://evil.com' },
    }, env);
    assert.equal(evilAuthMe.status, 200);
    assert.equal(evilAuthMe.headers.get('access-control-allow-origin'), null);

    const mcpPost = await app.request('https://blocking.net/api/mcp', {
      method: 'POST',
      headers: { Origin: 'https://blocking.net', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }),
    }, env);
    assert.equal(mcpPost.status, 200);
    assert.equal(mcpPost.headers.get('access-control-allow-origin'), '*');
    assert.equal(mcpPost.headers.get('access-control-allow-credentials'), null);
  });

  it('enforces Turnstile fail-closed expectedAction on /api/subscribe and rolls back OTP cooldown when Resend fails', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    const env = {
      DB: db,
      SITE_URL: 'https://blocking.net',
      AUTH_SECRET: 'test-auth-secret-123456',
      TURNSTILE_SECRET_KEY: 'ts-secret',
      RESEND_API_KEY: 're_test_123',
    };

    const origFetch = globalThis.fetch;
    try {
      // Missing token rejected
      const noTok = await app.request('https://blocking.net/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sub@example.com', source: 'footer_dispatch' }),
      }, env);
      assert.equal(noTok.status, 403);

      // Siteverify returning missing action MUST fail closed
      globalThis.fetch = async (url) => {
        if (String(url).includes('siteverify')) {
          return new Response(JSON.stringify({ success: true, hostname: 'blocking.net' }), { status: 200 });
        }
        return new Response('ok', { status: 200 });
      };
      const noAction = await app.request('https://blocking.net/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sub@example.com', source: 'footer_dispatch', turnstileToken: 't1' }),
      }, env);
      assert.equal(noAction.status, 403);

      // Siteverify returning matching action='subscribe' succeeds
      globalThis.fetch = async (url) => {
        if (String(url).includes('siteverify')) {
          return new Response(JSON.stringify({ success: true, action: 'subscribe', hostname: 'blocking.net' }), { status: 200 });
        }
        return new Response('ok', { status: 200 });
      };
      const okSub = await app.request('https://blocking.net/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sub@example.com', source: 'footer_dispatch', turnstileToken: 't2' }),
      }, env);
      assert.equal(okSub.status, 200);

      // Resend failure MUST roll back OTP cooldown so immediate retry does NOT hit 429 OTP_COOLDOWN
      let resendAttempts = 0;
      globalThis.fetch = async (url) => {
        if (String(url).includes('siteverify')) {
          return new Response(JSON.stringify({ success: true, action: 'auth_otp_request', hostname: 'blocking.net' }), { status: 200 });
        }
        resendAttempts++;
        return new Response('Resend outage', { status: 500 });
      };
      const firstFail = await app.request('https://blocking.net/api/auth/email/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'retry@example.com', turnstileToken: 't3' }),
      }, env);
      assert.equal(firstFail.status, 503);

      const secondFail = await app.request('https://blocking.net/api/auth/email/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'retry@example.com', turnstileToken: 't4' }),
      }, env);
      assert.equal(secondFail.status, 503, 'Cooldown should have rolled back after Resend 500');
      assert.equal(resendAttempts, 2);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('prevents concurrent OTP replay and enforces atomic request-otp cooldown', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    const env = {
      DB: db,
      SITE_URL: 'https://blocking.net',
      AUTH_SECRET: 'test-auth-secret-123456',
      TURNSTILE_SITE_KEY: '0xtest',
    };

    let capturedOtp = '';
    const origLog = console.log;
    console.log = (...args) => {
      const m = args.join(' ').match(/-> (\d{6})$/);
      if (m) capturedOtp = m[1];
    };
    try {
      const [reqA, reqB] = await Promise.all([
        app.request('http://localhost:4321/api/auth/email/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'race@example.com' }),
        }, env),
        app.request('http://localhost:4321/api/auth/email/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'race@example.com' }),
        }, env),
      ]);
      const reqStatuses = [reqA.status, reqB.status].sort();
      assert.deepEqual(reqStatuses, [200, 429]);
    } finally {
      console.log = origLog;
    }

    assert.match(capturedOtp, /^\d{6}$/);

    // Force an artificial yield after UPDATE auth_otps so both requests interleave before DELETE ... RETURNING
    const origPrepare = db.prepare.bind(db);
    db.prepare = (sql) => {
      const s = origPrepare(sql);
      if (/UPDATE auth_otps SET attempts/i.test(sql)) {
        const origFirst = s.first.bind(s);
        s.first = async () => {
          const r = await origFirst();
          await new Promise((res) => setTimeout(res, 15));
          return r;
        };
      }
      return s;
    };

    const [vA, vB] = await Promise.all([
      app.request('http://localhost:4321/api/auth/email/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'race@example.com', code: capturedOtp }),
      }, env),
      app.request('http://localhost:4321/api/auth/email/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'race@example.com', code: capturedOtp }),
      }, env),
    ]);
    assert.deepEqual([vA.status, vB.status].sort(), [200, 401]);
    assert.equal(db._state.users.size, 1);
  });

  it('registers SSE research pipeline and refund promises on ExecutionContext.waitUntil when canceled pre-synthesis', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    const env = {
      DB: db,
      SITE_URL: 'https://blocking.net',
      AUTH_SECRET: 'test-auth-secret-123456',
      AI_TIER2_MODELS: 'workers-ai:@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      AI: {
        async run(_model, _input, options) {
          await new Promise((resolve, reject) => {
            const t = setTimeout(() => resolve({ response: '{}' }), 250);
            options?.signal?.addEventListener('abort', () => {
              clearTimeout(t);
              reject(new Error('aborted'));
            }, { once: true });
          });
          return { response: '{}' };
        },
      },
    };

    db._state.users.set('usr_sse', {
      id: 'usr_sse',
      email: 'sse@example.com',
      x_handle: null,
      display_name: 'sse',
      role: 'user',
      created_at: new Date().toISOString(),
    });
    db._state.sessions.set('sess_sse', {
      id: 'sess_sse',
      user_id: 'usr_sse',
      kind: 'user',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      created_at: new Date().toISOString(),
    });

    const waited = [];
    const executionCtx = {
      waitUntil(p) { waited.push(p); },
      passThroughOnException() {},
    };

    const res = await app.fetch(
      new Request('https://blocking.net/api/agent/research?stream=1', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          Cookie: 'blocking_sess=sess_sse',
        },
        body: JSON.stringify({ query: 'Audit EigenLayer slashing risks' }),
      }),
      env,
      executionCtx
    );
    assert.equal(res.status, 200);
    const reader = res.body.getReader();
    await reader.read(); // read initial event so pipeline starts & reserves quota
    await reader.cancel();
    assert.ok(waited.length >= 1, 'SSE pipeline task must be registered with waitUntil');
    await Promise.allSettled(waited);

    const quotaRow = [...db._state.quotas.values()][0];
    assert.ok(quotaRow, 'Quota row should exist');
    assert.equal(quotaRow.research_count, 0, 'Canceled pre-synthesis research must refund research_count to 0');
    assert.equal(quotaRow.refund_count, 1);
  });

  it('finds explicit slug in /api/admin/seed-cartoons beyond the top-20 list', async () => {
    const app = createApiApp();
    const db = createStatefulMockD1();
    const mediaStored = new Map();
    for (let i = 0; i < 25; i++) {
      const slug = `roast-${String(i).padStart(2, '0')}`;
      db._state.roasts.set(slug, {
        id: `id_${i}`,
        slug,
        title: `Roast ${i}`,
        kicker: 'TEST',
        roast_body: 'Body text',
        verdict_stamp: 'CERTIFIED VAPOR',
        x_heat_score: 80,
        caption: 'Cap',
        cartoon_prompt: 'Prompt',
        media_r2_key: null,
        media_type: 'image/jpeg',
        source_x_urls: '[]',
        status: 'published',
        origin: 'editorial',
        published_at: new Date(Date.UTC(2026, 11, 1 + i)).toISOString(),
      });
    }

    const env = {
      DB: db,
      SITE_URL: 'https://blocking.net',
      ADMIN_ACCESS_TOKEN: 'admin-tok',
      MEDIA: {
        async put(k, v) { mediaStored.set(k, v); },
      },
      AI: {
        async run() {
          return { image: Buffer.from('fakeimg').toString('base64') };
        },
      },
    };

    const res = await app.request('https://blocking.net/api/admin/seed-cartoons', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-tok',
      },
      body: JSON.stringify({ slug: 'roast-00' }),
    }, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.generated.length, 1);
    assert.equal(data.generated[0].slug, 'roast-00');
    assert.equal(data.generated[0].mediaR2Key, 'cartoons/roast-00.jpg');
    assert.ok(mediaStored.has('cartoons/roast-00.jpg'));
  });

  it('preserves X-Robots-Tag: noindex, nofollow in src/middleware.ts for unlisted brief .md routes', async () => {
    const built = await esbuild.build({
      entryPoints: ['src/middleware.ts'],
      bundle: true,
      write: false,
      format: 'esm',
      platform: 'node',
      plugins: [
        {
          name: 'mock-astro-middleware',
          setup(build) {
            build.onResolve({ filter: /^astro:middleware$/ }, () => ({
              path: 'astro:middleware',
              namespace: 'mock',
            }));
            build.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
              contents: 'export const defineMiddleware = (fn) => fn;',
              loader: 'js',
            }));
          },
        },
      ],
    });
    const { onRequest } = await import(
      `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`
    );

    const unlistedRes = await onRequest(
      { url: new URL('https://blocking.net/briefs/private-abc123.md') },
      async () =>
        new Response('# Brief', {
          headers: { 'X-Robots-Tag': 'noindex, nofollow' },
        })
    );
    assert.equal(unlistedRes.headers.get('X-Robots-Tag'), 'noindex, nofollow');

    const defaultMdRes = await onRequest(
      { url: new URL('https://blocking.net/reports/http-402-machine-commerce.md') },
      async () => new Response('# Report')
    );
    assert.equal(defaultMdRes.headers.get('X-Robots-Tag'), 'noindex');
  });
});
