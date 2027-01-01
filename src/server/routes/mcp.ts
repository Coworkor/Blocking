import { Hono, type Context } from 'hono';
import { LEARN_CATALOG, REPORT_CATALOG } from '../../data/catalog';
import { GLOSSARY_TERMS, getGlossaryTerm, searchGlossaryTerms } from '../../data/glossary';
import { fetchLiveTelemetry } from '../ai/telemetry';
import {
  formatBriefCleanMarkdown,
  formatRoastCleanMarkdown,
  getCleanArticleMarkdown,
} from '../content/markdown';
import { searchBlockingCorpus, type SearchCollectionType } from '../content/search';
import { getBriefBySlug, getRoastBySlug, listPublicBriefs, listRoastSignals, toPublicBriefDto } from '../db/content';
import { checkBurstRateLimit, getNormalizedClientIp, mcpCors, safeWaitUntil, type AppEnv } from '../middleware';

const MAX_MCP_BODY_BYTES = 256 * 1024;
const VALID_SEARCH_TYPES = new Set<string>(['report', 'learn', 'glossary', 'roast', 'brief']);

const MCP_TOOL_NAMES = [
  'get_latest_roasts',
  'search_research_briefs',
  'list_reports',
  'list_learn_guides',
  'lookup_glossary_term',
  'get_site_overview',
  'search_blocking_corpus',
  'get_article_content',
  'get_protocol_telemetry',
] as const;

const MCP_METHODS_REQUIRING_NAME = new Set(['tools/call', 'prompts/get']);
const MCP_METHODS_REQUIRING_URI = new Set(['resources/read']);

const MCP_PROMPTS = [
  {
    name: 'audit_tokenomics_fdv',
    description: 'Forensic framework auditing Low-Float / High-FDV unlock overhang vs external revenue.',
    arguments: [{ name: 'project', description: 'Token or AI protocol name to audit', required: true }],
  },
  {
    name: 'audit_agent_custody_stack',
    description: 'Security checklist comparing EIP-7702, ERC-4337, and ERC-7579 session-key blast radius.',
    arguments: [{ name: 'architecture', description: 'Wallet or agent custody setup to evaluate', required: true }],
  },
  {
    name: 'evaluate_depin_unit_economics',
    description: 'Unit-economics test separating organic bare-metal compute/power demand from token subsidies.',
    arguments: [{ name: 'network', description: 'DePIN or decentralized compute network name', required: true }],
  },
] as const;

const MCP_RESOURCE_TEMPLATES = [
  {
    uriTemplate: 'blocking://reports/{slug}',
    name: 'Deep Dive Report (Clean Markdown)',
    description: 'Full clean Markdown text and benchmark tables for any BLOCKING report.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'blocking://learn/{slug}',
    name: 'Learn Hub Guide (Clean Markdown)',
    description: 'Full clean Markdown lesson text across Curious, Builder, and Skeptic tracks.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'blocking://glossary/{id}',
    name: 'Canonical Glossary Term',
    description: 'Plain-English definition and cynic translation for any AI × Web3 term.',
    mimeType: 'application/json',
  },
] as const;

function validateMcpHeaderParity(
  c: Context<AppEnv>,
  rpc: {
    method: string;
    params?: {
      name?: unknown;
      uri?: unknown;
      _meta?: Record<string, unknown>;
    };
  }
): boolean {
  const hdrMethod = c.req.header('mcp-method');
  const hdrName = c.req.header('mcp-name');
  const hdrVer = c.req.header('mcp-protocol-version');
  const metaVer = rpc.params?._meta?.['io.modelcontextprotocol/protocolVersion'];
  const is2026 = hdrVer === '2026-07-28' || metaVer === '2026-07-28';

  if (hdrVer && typeof metaVer === 'string' && hdrVer !== metaVer) return false;
  if (hdrMethod && hdrMethod !== rpc.method) return false;

  if (is2026) {
    if (hdrVer !== '2026-07-28' || metaVer !== '2026-07-28' || hdrMethod !== rpc.method) {
      return false;
    }
  }

  if (MCP_METHODS_REQUIRING_NAME.has(rpc.method)) {
    const paramName = typeof rpc.params?.name === 'string' ? rpc.params.name.trim() : '';
    if (is2026 && (!paramName || !hdrName || hdrName !== paramName)) return false;
    if (!is2026 && hdrName !== undefined && (!paramName || hdrName !== paramName)) return false;
    return true;
  }

  if (MCP_METHODS_REQUIRING_URI.has(rpc.method)) {
    const paramUri = typeof rpc.params?.uri === 'string' ? rpc.params.uri.trim() : '';
    if (is2026 && (!paramUri || !hdrName || hdrName !== paramUri)) return false;
    if (!is2026 && hdrName !== undefined && (!paramUri || hdrName !== paramUri)) return false;
    return true;
  }

  if (hdrName !== undefined) return false;
  return true;
}

export const mcpRoutes = new Hono<AppEnv>();

mcpRoutes.use('/mcp', mcpCors);

mcpRoutes.get('/mcp', (c) => {
  return c.json({
    name: 'blocking-net-mcp',
    version: '2.0.0',
    protocol: '2026-07-28',
    supportedProtocols: ['2026-07-28', '2025-03-26', '2024-11-05'],
    description: 'BLOCKING (blocking.net) AI x Blockchain intelligence, full-text corpus & live telemetry MCP server',
    capabilities: ['tools', 'resources', 'prompts'],
    tools: [...MCP_TOOL_NAMES],
    prompts: MCP_PROMPTS.map((p) => p.name),
    llmsTxt: 'https://blocking.net/llms.txt',
    llmsFullTxt: 'https://blocking.net/llms-full.txt',
  });
});

mcpRoutes.post('/mcp', async (c) => {
  const contentLength = Number(c.req.header('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_MCP_BODY_BYTES) {
    return c.json(
      { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Payload too large (max 256 KB)' } },
      413
    );
  }

  const rawBody = await c.req.text();
  if (rawBody.length > MAX_MCP_BODY_BYTES) {
    return c.json(
      { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Payload too large (max 256 KB)' } },
      413
    );
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(rawBody);
  } catch {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
  }

  if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }, 400);
  }

  const rpc = parsedUnknown as {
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
  };

  if (rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string' || !rpc.method) {
    return c.json({ jsonrpc: '2.0', id: rpc.id ?? null, error: { code: -32600, message: 'Invalid Request' } }, 400);
  }

  const id = rpc.id ?? null;

  if (!validateMcpHeaderParity(c, { method: rpc.method, params: rpc.params })) {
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
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: { name: 'blocking-net', version: '2.0.0' },
      },
    });
  }

  if (rpc.method === 'ping') {
    return c.json({ jsonrpc: '2.0', id, result: {} });
  }

  if (rpc.method === 'notifications/initialized' || rpc.method === 'notifications/cancelled') {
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
            inputSchema: { type: 'object', properties: { limit: { type: 'number', description: 'Max items (1-10)' } } },
          },
          {
            name: 'search_research_briefs',
            description: 'Search listed AI x Blockchain Deep Research briefs on blocking.net.',
            inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Optional keyword filter' } } },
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
            description: 'Return BLOCKING editorial sections, plain-text LLM mirrors, and MCP capabilities.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'search_blocking_corpus',
            description: 'Run weighted keyword search across all 5 BLOCKING collections (Reports, Learn, Glossary, Roasts, Listed Briefs).',
            inputSchema: {
              type: 'object',
              properties: {
                query: { type: 'string', description: 'Search query keywords or protocol/EIP name' },
                type: { type: 'string', enum: ['all', 'report', 'learn', 'glossary', 'roast', 'brief'], description: 'Optional collection filter' },
                limit: { type: 'number', description: 'Max results (1-25, default 10)' },
              },
              required: ['query'],
            },
          },
          {
            name: 'get_article_content',
            description: 'Read the full clean Markdown text and benchmark metadata of any Report, Learn guide, Roast, or Listed Brief.',
            inputSchema: {
              type: 'object',
              properties: {
                collection: { type: 'string', enum: ['report', 'learn', 'roast', 'brief'], description: 'Target content collection' },
                slug: { type: 'string', description: 'Article slug (e.g. http-402-machine-commerce)' },
              },
              required: ['collection', 'slug'],
            },
          },
          {
            name: 'get_protocol_telemetry',
            description: 'Fetch live Edge-cached CoinGecko market metrics (price, MCap, FDV, circulating float) and DeFiLlama protocol/chain TVL.',
            inputSchema: {
              type: 'object',
              properties: { query: { type: 'string', description: 'Token, protocol, or comparison query (e.g. Bittensor vs Virtuals)' } },
              required: ['query'],
            },
          },
        ],
      },
    });
  }

  if (rpc.method === 'tools/call') {
    const toolName = String(rpc.params?.name ?? '').trim();
    const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
    const ipBucket = getNormalizedClientIp(c);

    if (toolName === 'get_latest_roasts') {
      const rawL = Number(args.limit ?? 5);
      const limit = Number.isFinite(rawL) ? Math.min(10, Math.max(1, Math.floor(rawL))) : 5;
      const roasts = c.env?.DB ? await listRoastSignals(c.env.DB, limit) : [];
      const sanitized = roasts.map(({ cartoonPrompt: _cp, ...rest }) => ({
        ...rest,
        url: `https://blocking.net/signals/${rest.slug}`,
        markdownUrl: `https://blocking.net/signals/${rest.slug}.md`,
      }));
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(sanitized, null, 2) }] },
      });
    }

    if (toolName === 'search_research_briefs') {
      const q = String(args.query ?? '').trim();
      if (q) {
        const hits = await searchBlockingCorpus(c.env, q, {
          types: ['brief'],
          limit: 10,
          origin: new URL(c.req.url).origin,
        });
        return c.json({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: JSON.stringify(hits, null, 2) }] },
        });
      }
      const briefs = c.env?.DB ? (await listPublicBriefs(c.env.DB, 10, false, false)).map(toPublicBriefDto) : [];
      const formatted = briefs.map((b) => ({
        ...b,
        url: `https://blocking.net/briefs/${b.slug}`,
        markdownUrl: `https://blocking.net/briefs/${b.slug}.md`,
      }));
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(formatted, null, 2) }] },
      });
    }

    if (toolName === 'list_reports') {
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                REPORT_CATALOG.map((r) => ({ ...r, markdownUrl: `https://blocking.net/reports/${r.slug}.md` })),
                null,
                2
              ),
            },
          ],
        },
      });
    }

    if (toolName === 'list_learn_guides') {
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                LEARN_CATALOG.map((l) => ({ ...l, markdownUrl: `https://blocking.net/learn/${l.slug}.md` })),
                null,
                2
              ),
            },
          ],
        },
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
                  sections: ['/agent/', '/signals', '/reports/', '/learn/', '/glossary/', '/briefs', '/about/'],
                  llmsTxt: 'https://blocking.net/llms.txt',
                  llmsFullTxt: 'https://blocking.net/llms-full.txt',
                  markdownMirrors: [
                    'https://blocking.net/reports/{slug}.md',
                    'https://blocking.net/learn/{slug}.md',
                    'https://blocking.net/signals/{slug}.md',
                    'https://blocking.net/briefs/{slug}.md',
                  ],
                  counts: {
                    reports: REPORT_CATALOG.length,
                    learnGuides: LEARN_CATALOG.length,
                    glossaryTerms: GLOSSARY_TERMS.length,
                    mcpTools: MCP_TOOL_NAMES.length,
                  },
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

    if (toolName === 'search_blocking_corpus') {
      if (!(await checkBurstRateLimit(c, 'mcp_search', ipBucket))) {
        return c.json({ jsonrpc: '2.0', id, error: { code: -32029, message: 'Rate limit exceeded' } }, 429);
      }
      const query = String(args.query ?? '').slice(0, 160);
      const rawType = String(args.type ?? 'all').toLowerCase();
      const types: SearchCollectionType[] | undefined =
        rawType !== 'all' && VALID_SEARCH_TYPES.has(rawType) ? [rawType as SearchCollectionType] : undefined;
      const rawLim = Number(args.limit ?? 10);
      const limit = Number.isFinite(rawLim) ? Math.min(25, Math.max(1, Math.floor(rawLim))) : 10;
      const results = await searchBlockingCorpus(c.env, query, {
        limit,
        types,
        origin: new URL(c.req.url).origin,
      });
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify({ query, count: results.length, results }, null, 2) }] },
      });
    }

    if (toolName === 'get_article_content') {
      const rawCollection = String(args.collection ?? '').toLowerCase();
      const slug = String(args.slug ?? '').trim();
      if (!['report', 'learn', 'roast', 'brief'].includes(rawCollection) || !slug) {
        return c.json(
          { jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid collection or slug argument' } },
          400
        );
      }

      let markdown: string | null = null;
      if (rawCollection === 'report' || rawCollection === 'learn') {
        markdown = await getCleanArticleMarkdown({
          collection: rawCollection,
          slug,
          env: c.env,
          origin: new URL(c.req.url).origin,
        });
      } else if (rawCollection === 'roast' && c.env?.DB) {
        const roast = await getRoastBySlug(c.env.DB, slug, false);
        markdown = roast ? formatRoastCleanMarkdown(roast) : null;
      } else if (rawCollection === 'brief' && c.env?.DB) {
        const brief = await getBriefBySlug(c.env.DB, slug, false);
        markdown = brief && brief.isListed ? formatBriefCleanMarkdown(brief) : null;
      }

      if (!markdown) {
        return c.json({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: `Article not found: ${rawCollection}/${slug}` }],
          },
        });
      }
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: markdown }] },
      });
    }

    if (toolName === 'get_protocol_telemetry') {
      if (!(await checkBurstRateLimit(c, 'mcp_telemetry', ipBucket))) {
        return c.json({ jsonrpc: '2.0', id, error: { code: -32029, message: 'Rate limit exceeded' } }, 429);
      }
      const query = String(args.query ?? '').trim().slice(0, 160);
      if (query.length < 2) {
        return c.json(
          { jsonrpc: '2.0', id, error: { code: -32602, message: 'Query must be at least 2 characters' } },
          400
        );
      }
      const telemetry = await fetchLiveTelemetry(query, {
        env: c.env,
        signal: c.req.raw.signal,
        waitUntil: (p) => safeWaitUntil(c, p),
      });
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(telemetry, null, 2) }] },
      });
    }

    return c.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } });
  }

  if (rpc.method === 'resources/templates/list') {
    return c.json({ jsonrpc: '2.0', id, result: { resourceTemplates: MCP_RESOURCE_TEMPLATES } });
  }

  if (rpc.method === 'resources/list') {
    const resources = [
      { uri: 'blocking://llms-full', name: 'BLOCKING LLM Directory & Plain-Text Full Corpus Guide', mimeType: 'text/markdown' },
      { uri: 'blocking://index/llms', name: 'BLOCKING LLM Directory & Plain-Text Mirror Guide', mimeType: 'text/markdown' },
      ...REPORT_CATALOG.map((r) => ({
        uri: `blocking://reports/${r.slug}`,
        name: `[Report] ${r.title}`,
        description: `${r.category} · ${r.readingTime}`,
        mimeType: 'text/markdown',
      })),
      ...LEARN_CATALOG.map((l) => ({
        uri: `blocking://learn/${l.slug}`,
        name: `[Learn · ${l.track}] ${l.title}`,
        mimeType: 'text/markdown',
      })),
      {
        uri: 'blocking://glossary/all',
        name: `BLOCKING AI × Blockchain Glossary (${GLOSSARY_TERMS.length} Terms)`,
        mimeType: 'application/json',
      },
    ];
    return c.json({ jsonrpc: '2.0', id, result: { resources } });
  }

  if (rpc.method === 'resources/read') {
    const uri = String(rpc.params?.uri ?? '').trim();

    if (uri === 'blocking://index/llms' || uri === 'blocking://llms-full') {
      const overview = [
        '# BLOCKING Machine-Readable Corpus Index',
        '',
        '- Summary Index: https://blocking.net/llms.txt',
        '- Full Corpus Bundle: https://blocking.net/llms-full.txt',
        `- Reports (${REPORT_CATALOG.length}): https://blocking.net/reports/{slug}.md`,
        `- Learn Guides (${LEARN_CATALOG.length}): https://blocking.net/learn/{slug}.md`,
        '- Daily Roasts: https://blocking.net/signals/{slug}.md',
        '- Listed AI Briefs: https://blocking.net/briefs/{slug}.md',
      ].join('\n');
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { contents: [{ uri, mimeType: 'text/markdown', text: overview }] },
      });
    }

    if (uri === 'blocking://glossary/all') {
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(GLOSSARY_TERMS, null, 2) }] },
      });
    }

    if (uri.startsWith('blocking://glossary/')) {
      const termId = uri.slice('blocking://glossary/'.length).trim();
      const term = getGlossaryTerm(termId);
      if (!term) {
        return c.json({ jsonrpc: '2.0', id, error: { code: -32002, message: `Resource not found: ${uri}` } }, 404);
      }
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(term, null, 2) }] },
      });
    }

    if (uri.startsWith('blocking://reports/') || uri.startsWith('blocking://learn/')) {
      const isReport = uri.startsWith('blocking://reports/');
      const slug = uri.slice(isReport ? 'blocking://reports/'.length : 'blocking://learn/'.length).trim();
      const markdown = await getCleanArticleMarkdown({
        collection: isReport ? 'report' : 'learn',
        slug,
        env: c.env,
        origin: new URL(c.req.url).origin,
      });
      if (!markdown) {
        return c.json({ jsonrpc: '2.0', id, error: { code: -32002, message: `Resource not found: ${uri}` } }, 404);
      }
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { contents: [{ uri, mimeType: 'text/markdown', text: markdown }] },
      });
    }

    return c.json({ jsonrpc: '2.0', id, error: { code: -32002, message: `Unsupported resource URI: ${uri}` } }, 404);
  }

  if (rpc.method === 'prompts/list') {
    return c.json({ jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } });
  }

  if (rpc.method === 'prompts/get') {
    const promptName = String(rpc.params?.name ?? '').trim();
    const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;

    if (promptName === 'audit_tokenomics_fdv') {
      const project = String(args.project ?? 'the target AI token').trim();
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          description: `BLOCKING forensic tokenomics & FDV audit for ${project}`,
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Using BLOCKING's forensic methodology (first call \`get_protocol_telemetry\` and \`search_blocking_corpus\` for "${project}"), audit:\n1. Circulating Float vs. FDV Overhang & cliff unlock velocity.\n2. External non-subsidized fee revenue (USDC/ETH) vs. reflexive token emissions.\n3. Governance & treasury concentration risks.\nConclude with a falsifiable verdict stamp.`,
              },
            },
          ],
        },
      });
    }

    if (promptName === 'audit_agent_custody_stack') {
      const arch = String(args.architecture ?? 'autonomous agent wallet').trim();
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          description: `BLOCKING smart-account & blast-radius audit for ${arch}`,
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Consult BLOCKING's custody research via \`search_blocking_corpus\` (query: "EIP-7702 ERC-7579 session keys") and evaluate "${arch}" across:\n1. Root key isolation vs. prompt-injection drain blast radius.\n2. On-chain deterministic policy hooks (epoch spend caps, target/selector allowlists).\n3. Emergency revocation & kill-switch latency.`,
              },
            },
          ],
        },
      });
    }

    if (promptName === 'evaluate_depin_unit_economics') {
      const network = String(args.network ?? 'target DePIN network').trim();
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          description: `BLOCKING DePIN demand vs. subsidy audit for ${network}`,
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Fetch live metrics via \`get_protocol_telemetry\` and search BLOCKING DePIN reports via \`search_blocking_corpus\` for "${network}". Separate:\n1. Verified enterprise/developer utilization & burn-mint equilibrium.\n2. Hardware interconnect, latency, or power-delivery bottlenecks vs. hyperscalers.\n3. Supply-side hardware payback math once token subsidies decay.`,
              },
            },
          ],
        },
      });
    }

    return c.json({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown prompt: ${promptName}` } }, 404);
  }

  return c.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unsupported method: ${rpc.method}` } });
});

mcpRoutes.all('/mcp', (c) => {
  c.header('Allow', 'GET, POST, OPTIONS');
  return c.json({ ok: false, error: 'Method Not Allowed' }, 405);
});
