import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

function honoRequest(args) {
  const res = spawnSync('pnpm', ['exec', 'hono', 'request', ...args], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const m = (res.stdout || '').match(/\{[\s\S]*\}/);
  assert.ok(m, `Expected JSON output from hono request: ${res.stdout}`);
  return JSON.parse(m[0]).data;
}

describe('Hono API & MCP contracts', () => {
  it('serves health, glossary, and reports catalogs', () => {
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

  it('rejects unauthenticated admin access', () => {
    const stats = honoRequest(['/api/admin/stats', 'src/server/api.ts']);
    assert.equal(stats.status, 401);

    const login = honoRequest([
      '-X', 'POST',
      '-H', 'Content-Type: application/json',
      '-d', JSON.stringify({ token: 'wrong-token' }),
      '/api/admin/login',
      'src/server/api.ts',
    ]);
    assert.equal(login.status, 401);
  });

  it('enforces MCP 2026-07-28 header parity and returns accurate lookup payload', () => {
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

    const missingMeta = honoRequest([
      '-X', 'POST',
      '-H', 'Content-Type: application/json',
      '-H', 'MCP-Protocol-Version: 2026-07-28',
      '-H', 'Mcp-Method: tools/call',
      '-H', 'Mcp-Name: lookup_glossary_term',
      '-d', JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'lookup_glossary_term', arguments: { query: 'http-402' } },
      }),
      '/api/mcp',
      'src/server/api.ts',
    ]);
    assert.equal(missingMeta.status, 400);
    assert.equal(missingMeta.body.error.code, -32020);
  });

  it('returns 503 cleanly for auth/subscribe routes when DB binding is absent and keeps /api/subscribe session-free', async () => {
    const xRes = honoRequest([
      '-X', 'POST',
      '-H', 'Content-Type: application/json',
      '-d', JSON.stringify({ handle: '@alice' }),
      '/api/auth/x-connect',
      'src/server/api.ts',
    ]);
    assert.equal(xRes.status, 503);

    const subRes = honoRequest([
      '-X', 'POST',
      '-H', 'Content-Type: application/json',
      '-d', JSON.stringify({ email: 'reader@example.com', source: 'homepage_strip' }),
      '/api/subscribe',
      'src/server/api.ts',
    ]);
    assert.equal(subRes.status, 503);
    assert.equal(subRes.headers?.['set-cookie'], undefined);

    const fs = await import('node:fs');
    const apiSrc = fs.readFileSync('src/server/api.ts', 'utf8');
    const subBlock = apiSrc.match(/apiApp\.post\('\/subscribe'[\s\S]*?\n\}\);/)?.[0] || '';
    assert.ok(subBlock.includes('recordSubscriber('), '/api/subscribe must call recordSubscriber');
    assert.equal(subBlock.includes('issueSessionCookie'), false, '/api/subscribe must not issue session cookies');
    assert.equal(subBlock.includes('getOrCreateUserByEmail'), false, '/api/subscribe must not create auth users');
  });
});
