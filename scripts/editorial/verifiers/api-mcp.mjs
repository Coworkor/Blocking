import { spawnSync } from 'node:child_process';
import { ROOT } from '../lib/config.mjs';

export function verifyApiMcp(ctx) {
  const { terms, expectedCatalog, errors } = ctx;
  const latestTermId = terms[terms.length - 1]?.id || 'http-402';
  const sampleReportSlug = expectedCatalog.reports[0]?.slug || 'http-402-machine-commerce';

  const batchSteps = [
    // REST API, unified search & catalog endpoints
    { path: '/api/health', expect: { status: 200, body: { ok: true } } },
    { path: '/api/search?q=http-402', expect: { status: 200, body: { ok: true } } },
    { path: '/api/glossary', expect: { status: 200, body: { ok: true, count: terms.length } } },
    { path: '/api/reports', expect: { status: 200, body: { ok: true, count: expectedCatalog.reports.length } } },

    // Legacy MCP 2025-03-26 / 2024-11-05 compatibility
    {
      method: 'POST',
      path: '/api/mcp',
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'editorial-cli', version: '2.0' } },
      },
      expect: { status: 200 },
    },
    { method: 'POST', path: '/api/mcp', body: { jsonrpc: '2.0', id: 2, method: 'tools/list' }, expect: { status: 200 } },
    { method: 'POST', path: '/api/mcp', body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_site_overview', arguments: {} } }, expect: { status: 200 } },
    { method: 'POST', path: '/api/mcp', body: { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_reports', arguments: {} } }, expect: { status: 200 } },
    { method: 'POST', path: '/api/mcp', body: { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'list_learn_guides', arguments: {} } }, expect: { status: 200 } },
    { method: 'POST', path: '/api/mcp', body: { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'lookup_glossary_term', arguments: { query: latestTermId } } }, expect: { status: 200 } },
    { method: 'POST', path: '/api/mcp', body: { jsonrpc: '2.0', id: 7, method: 'resources/list' }, expect: { status: 200 } },
    { method: 'POST', path: '/api/mcp', body: { jsonrpc: '2.0', id: 8, method: 'prompts/list' }, expect: { status: 200 } },

    // Stateless MCP 2026-07-28 positive & hardened negative (-32020 HeaderMismatch) contracts
    { method: 'GET', path: '/api/mcp', expect: { status: 200, body: { protocol: '2026-07-28' } } },
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': 'lookup_glossary_term',
      },
      body: {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: {
          name: 'lookup_glossary_term',
          arguments: { query: 'http-402' },
          _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
        },
      },
      expect: { status: 200 },
    },
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'resources/read',
        'Mcp-Name': `blocking://reports/${sampleReportSlug}`,
      },
      body: {
        jsonrpc: '2.0',
        id: 15,
        method: 'resources/read',
        params: {
          uri: `blocking://reports/${sampleReportSlug}`,
          _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
        },
      },
      expect: { status: 200 },
    },
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'prompts/get',
        'Mcp-Name': 'audit_tokenomics_fdv',
      },
      body: {
        jsonrpc: '2.0',
        id: 16,
        method: 'prompts/get',
        params: {
          name: 'audit_tokenomics_fdv',
          arguments: { project: 'Virtuals' },
          _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
        },
      },
      expect: { status: 200 },
    },
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/list',
        'Mcp-Name': 'lookup_glossary_term',
      },
      body: {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: {
          name: 'lookup_glossary_term',
          arguments: { query: 'http-402' },
          _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
        },
      },
      expect: { status: 400, body: { error: { code: -32020, message: 'HeaderMismatch' } } },
    },
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
      },
      body: { jsonrpc: '2.0', id: 12, method: 'tools/list' },
      expect: { status: 400, body: { error: { code: -32020, message: 'HeaderMismatch' } } },
    },
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/list',
        'Mcp-Name': 'unexpected_tool',
      },
      body: {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/list',
        params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } },
      },
      expect: { status: 400, body: { error: { code: -32020, message: 'HeaderMismatch' } } },
    },
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': 'lookup_glossary_term',
      },
      body: {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: { name: 'lookup_glossary_term', arguments: { query: 'http-402' } },
      },
      expect: { status: 400, body: { error: { code: -32020, message: 'HeaderMismatch' } } },
    },
    // Empty-param bypass hardening: tools/call without params.name & without Mcp-Name MUST fail -32020
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/call',
      },
      body: {
        jsonrpc: '2.0',
        id: 17,
        method: 'tools/call',
        params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } },
      },
      expect: { status: 400, body: { error: { code: -32020, message: 'HeaderMismatch' } } },
    },
    // Empty-uri bypass hardening: resources/read without params.uri & without Mcp-Name MUST fail -32020
    {
      method: 'POST',
      path: '/api/mcp',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'resources/read',
      },
      body: {
        jsonrpc: '2.0',
        id: 18,
        method: 'resources/read',
        params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } },
      },
      expect: { status: 400, body: { error: { code: -32020, message: 'HeaderMismatch' } } },
    },
  ];

  const batchLines = batchSteps.map((s) => JSON.stringify(s)).join('\n') + '\n';
  const res = spawnSync('pnpm', ['exec', 'hono', 'batch', '--compact', '-', 'src/server/api.ts'], {
    cwd: ROOT,
    input: batchLines,
    encoding: 'utf8',
  });

  if (res.status !== 0) {
    errors.push(`Hono API/MCP batch failed (exit ${res.status}): ${res.stderr || res.stdout}`);
    return;
  }

  const m = res.stdout.match(/\{[\s\S]*\}/);
  if (!m) {
    errors.push('Could not parse Hono batch JSON output');
    return;
  }

  const parsed = JSON.parse(m[0]);
  const summary = parsed.data?.summary;
  if (!summary || summary.failed > 0) {
    errors.push(`Hono batch failures: ${JSON.stringify(parsed.data?.steps)}`);
    return;
  }

  // Deep body assertions
  const bodyChecks = [
    {
      label: 'MCP 2026-07-28 lookup_glossary_term(http-402)',
      args: [
        'exec', 'hono', 'request', '-X', 'POST',
        '-H', 'Content-Type: application/json',
        '-H', 'MCP-Protocol-Version: 2026-07-28',
        '-H', 'Mcp-Method: tools/call',
        '-H', 'Mcp-Name: lookup_glossary_term',
        '-d', JSON.stringify({
          jsonrpc: '2.0',
          id: 20,
          method: 'tools/call',
          params: {
            name: 'lookup_glossary_term',
            arguments: { query: 'http-402' },
            _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
          },
        }),
        '/api/mcp', 'src/server/api.ts',
      ],
      mustContain: '"id": "http-402"',
    },
    {
      label: `MCP 2026-07-28 get_article_content(report/${sampleReportSlug})`,
      args: [
        'exec', 'hono', 'request', '-X', 'POST',
        '-H', 'Content-Type: application/json',
        '-H', 'MCP-Protocol-Version: 2026-07-28',
        '-H', 'Mcp-Method: tools/call',
        '-H', 'Mcp-Name: get_article_content',
        '-d', JSON.stringify({
          jsonrpc: '2.0',
          id: 22,
          method: 'tools/call',
          params: {
            name: 'get_article_content',
            arguments: { collection: 'report', slug: sampleReportSlug },
            _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
          },
        }),
        '/api/mcp', 'src/server/api.ts',
      ],
      mustContain: `https://blocking.net/reports/${sampleReportSlug}/`,
    },
    {
      label: 'MCP 2026-07-28 search_blocking_corpus(EIP-7702)',
      args: [
        'exec', 'hono', 'request', '-X', 'POST',
        '-H', 'Content-Type: application/json',
        '-H', 'MCP-Protocol-Version: 2026-07-28',
        '-H', 'Mcp-Method: tools/call',
        '-H', 'Mcp-Name: search_blocking_corpus',
        '-d', JSON.stringify({
          jsonrpc: '2.0',
          id: 23,
          method: 'tools/call',
          params: {
            name: 'search_blocking_corpus',
            arguments: { query: 'EIP-7702' },
            _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
          },
        }),
        '/api/mcp', 'src/server/api.ts',
      ],
      mustContain: 'on-chain-ai-agent-stack',
    },
  ];

  for (const check of bodyChecks) {
    const r = spawnSync('pnpm', check.args, { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) {
      errors.push(`${check.label} failed (exit ${r.status}): ${r.stderr || r.stdout}`);
      continue;
    }
    const bodyMatch = (r.stdout || '').match(/\{[\s\S]*\}/);
    if (!bodyMatch) {
      errors.push(`${check.label} returned non-JSON output`);
      continue;
    }
    const outer = JSON.parse(bodyMatch[0]);
    const textPayload = outer?.data?.body?.result?.content?.[0]?.text || '';
    if (!textPayload.includes(check.mustContain)) {
      errors.push(`${check.label} response missing expected substring ${check.mustContain}`);
    }
  }

  if (!errors.some((e) => e.includes('MCP '))) {
    console.log(`Hono API & MCP batch: ${summary.passed}/${summary.total} passed + ${bodyChecks.length} deep body checks passed (failed: 0)`);
  }
}
