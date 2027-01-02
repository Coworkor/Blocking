import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Minimal browser global shims so maxBlockStore can be tested directly in Node
globalThis.window = globalThis;
globalThis.localStorage = {
  _map: new Map(),
  getItem(k) { return this._map.get(k) ?? null; },
  setItem(k, v) { this._map.set(k, String(v)); },
  removeItem(k) { this._map.delete(k); },
};
globalThis.document = {
  cookie: '',
  body: { dataset: {} },
  getElementById() { return null; },
};
globalThis.requestAnimationFrame = (cb) => {
  cb(0);
  return 1;
};
globalThis.cancelAnimationFrame = () => {};

async function loadStore() {
  const built = await esbuild.build({
    entryPoints: ['src/components/agent-island/maxBlockStore.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
  });
  const code = built.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const store = await loadStore();

describe('agent-island maxBlockStore regressions', () => {
  it('auto-runs companion mode when intent.autoRun === true without an explicit prompt (6a)', async () => {
    store.clearConversationThread();
    const origFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      const urlStr = String(url);
      calls.push({ url: urlStr, body: init?.body ? JSON.parse(init.body) : null });
      if (urlStr.startsWith('/api/auth/me')) {
        return new Response(JSON.stringify({ ok: true, authenticated: false, turnstileSiteKey: '' }), { status: 200 });
      }
      const enc = new TextEncoder();
      const body = new ReadableStream({
        start(c) {
          c.enqueue(enc.encode('data: {"token":"Roasted!"}\n\n'));
          c.enqueue(enc.encode('data: {"done":true,"provider":"test","tier":"tier2","remaining":2}\n\n'));
          c.close();
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    try {
      store.openMaxBlock({ kind: 'companion', mode: 'roast', autoRun: true });
      await new Promise((r) => setTimeout(r, 30));
      const companionCalls = calls.filter((c) => c.url === '/api/agent/companion');
      assert.equal(companionCalls.length, 1);
      assert.equal(companionCalls[0].body.mode, 'roast');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('preserves retryPrompt and excludes failed user+assistant turn pair from history on Retry (6b)', async () => {
    store.clearConversationThread();
    const origFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
      if (calls.length === 1) {
        return new Response(
          JSON.stringify({ ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'Boom', refunded: true, remaining: 3 }),
          { status: 503, headers: { 'content-type': 'application/json' } }
        );
      }
      const enc = new TextEncoder();
      const body = new ReadableStream({
        start(c) {
          c.enqueue(enc.encode('data: {"token":"Recovered"}\n\n'));
          c.enqueue(enc.encode('data: {"done":true,"provider":"test","tier":"tier2","remaining":2}\n\n'));
          c.close();
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };

    try {
      await store.runMaxBlockCompanion('ask', 'Audit EigenLayer slashing risk');
      const snap1 = store.getMaxBlockSnapshot();
      const failed = snap1.messages[snap1.messages.length - 1];
      assert.equal(failed.retryPrompt, 'Audit EigenLayer slashing risk');
      assert.equal(failed.error?.retryable, true);

      await store.runMaxBlockCompanion(failed.mode, failed.retryPrompt, {
        replaceAssistantId: failed.id,
      });
      assert.equal(calls.length, 2);
      assert.equal(calls[1].body.prompt, 'Audit EigenLayer slashing risk');
      assert.equal(calls[1].body.history.length, 0, 'Preceding failed user turn must be excluded from history');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('surfaces mid-stream interrupted:true done:true error frame and marks turn retryable (6c)', async () => {
    store.clearConversationThread();
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      const enc = new TextEncoder();
      const body = new ReadableStream({
        start(c) {
          c.enqueue(enc.encode('data: {"token":"Partial "}\n\n'));
          c.enqueue(enc.encode('data: {"error":"Stream exceeded maximum duration.","interrupted":true,"done":true}\n\n'));
          c.close();
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    try {
      await store.runMaxBlockCompanion('ask', 'Long question');
      const snap = store.getMaxBlockSnapshot();
      const last = snap.messages[snap.messages.length - 1];
      assert.equal(last.content, 'Partial ');
      assert.equal(last.interrupted, true);
      assert.equal(last.error?.retryable, true);
      assert.ok(last.error?.message.includes('maximum duration'));
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('reports refund + refreshes auth when canceling research during telemetry, vs slot-used during synthesis (8)', async () => {
    const origFetch = globalThis.fetch;
    let authCalls = 0;
    globalThis.fetch = async (url) => {
      if (String(url).includes('/api/auth/me')) {
        authCalls++;
        return new Response(JSON.stringify({ ok: true, authenticated: true, quotas: { companionRemaining: 60, companionLimit: 60, researchRemaining: 5, researchLimit: 5 } }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    };
    try {
      store.updateMaxBlockState({ researchLoading: true, researchStageKey: 'telemetry' });
      store.cancelResearchRun();
      await new Promise((r) => setTimeout(r, 20));
      assert.ok(store.getMaxBlockSnapshot().researchError.includes('refunded'));
      assert.equal(authCalls, 1);

      store.updateMaxBlockState({ researchLoading: true, researchStageKey: 'synthesis' });
      store.cancelResearchRun();
      await new Promise((r) => setTimeout(r, 20));
      assert.ok(store.getMaxBlockSnapshot().researchError.includes('remains used'));
      assert.equal(authCalls, 1, 'Should not refresh auth refund when canceled after synthesis started');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('marks turn interrupted and retryable on silent EOF without done:true frame', async () => {
    store.clearConversationThread();
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      const enc = new TextEncoder();
      const body = new ReadableStream({
        start(c) {
          c.enqueue(enc.encode('data: {"token":"Half answer"}\n\n'));
          c.close();
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    try {
      await store.runMaxBlockCompanion('ask', 'Silent EOF test');
      const last = store.getMaxBlockSnapshot().messages.at(-1);
      assert.equal(last.content, 'Half answer');
      assert.equal(last.interrupted, true);
      assert.equal(last.error?.code, 'STREAM_INTERRUPTED');
      assert.equal(last.error?.retryable, true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('awaits auth refresh when session hint cookie is set before opening Unlock Gate for research', async () => {
    const origFetch = globalThis.fetch;
    const origCookie = globalThis.document.cookie;
    globalThis.document.cookie = 'blocking_logged_in=1';
    store.updateMaxBlockState({
      gateOpen: false,
      researchLoading: false,
      auth: {
        ...store.getMaxBlockSnapshot().auth,
        authenticated: false,
        loaded: false,
      },
    });
    const calls = [];
    globalThis.fetch = async (url) => {
      const u = String(url);
      calls.push(u);
      if (u.startsWith('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            ok: true,
            authenticated: true,
            user: { email: 'me@example.com' },
            quotas: { companionRemaining: 60, companionLimit: 60, researchRemaining: 5, researchLimit: 5 },
          }),
          { status: 200 }
        );
      }
      if (u.startsWith('/api/agent/research')) {
        return new Response(
          JSON.stringify({ ok: false, code: 'DOMAIN_IRRELEVANT', error: 'Off topic' }),
          { status: 422, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 200 });
    };
    try {
      await store.executeMaxBlockResearch('Audit Virtuals');
      assert.equal(store.getMaxBlockSnapshot().gateOpen, false);
      assert.ok(calls.some((u) => u.startsWith('/api/auth/me')));
      assert.ok(calls.some((u) => u.startsWith('/api/agent/research')));
    } finally {
      globalThis.fetch = origFetch;
      globalThis.document.cookie = origCookie;
    }
  });

  it('preserves existing researchQuery when openMaxBlock receives an empty query string', () => {
    store.updateMaxBlockState({ researchQuery: 'Audit Bittensor dTAO' });
    store.openMaxBlock({ kind: 'research', query: '' });
    assert.equal(store.getMaxBlockSnapshot().researchQuery, 'Audit Bittensor dTAO');
  });

  it('renders identical HTML for UnlockGateDialog across SSR and initial client hydration', async () => {
    const req = createRequire(import.meta.url);
    const React = req('react');
    const { renderToString } = req('react-dom/server');
    const built = await esbuild.build({
      entryPoints: ['src/components/agent-island/UnlockGateDialog.tsx'],
      bundle: true,
      write: false,
      format: 'cjs',
      platform: 'node',
      external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'],
    });
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', built.outputFiles[0].text)(req, mod, mod.exports);
    const UnlockGateDialog = mod.exports.default;

    const origWindow = globalThis.window;
    const origDocument = globalThis.document;
    try {
      delete globalThis.window;
      delete globalThis.document;
      const ssrHtml = renderToString(React.createElement(UnlockGateDialog));

      globalThis.window = { location: { hostname: 'blocking.net' } };
      globalThis.document = {
        getElementById: (id) =>
          id === 'max-block-persist-shell'
            ? { dataset: { turnstileSitekey: '0x4AAAAAAGymPHn1iOjZloL0' } }
            : null,
        body: { dataset: { turnstileSitekey: '0x4AAAAAAGymPHn1iOjZloL0' } },
      };
      const clientHtml = renderToString(React.createElement(UnlockGateDialog));
      assert.equal(clientHtml, ssrHtml);
    } finally {
      globalThis.window = origWindow;
      globalThis.document = origDocument;
    }
  });
});
