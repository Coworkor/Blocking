export const prerender = true;

import type { APIRoute } from 'astro';
import { LEARN_CATALOG, REPORT_CATALOG } from '../data/catalog';
import { GLOSSARY_TERMS } from '../data/glossary';

const reportLines = REPORT_CATALOG.map(
  (r) => `- [${r.title}](${r.url}) ([Markdown](https://blocking.net/reports/${r.slug}.md)): ${r.category} (${r.readingTime})`
).join('\n');
const learnLines = LEARN_CATALOG.map(
  (l) => `- [${l.title}](${l.url}) ([Markdown](https://blocking.net/learn/${l.slug}.md)): Track ${l.track} Step ${l.stepOrder}`
).join('\n');

const LLMS_TXT = `# BLOCKING

> Interactive AI × Blockchain intelligence hub pairing Max Block (autonomous diligence AI Agent powered by a configurable 2-tier OpenAI Responses API + Cloudflare Workers AI runtime, CoinGecko, DeFiLlama & MCP) with satirical Daily Roasts, benchmarked Deep Dive Reports, a ${LEARN_CATALOG.length}-lesson Learn Hub, and Public AI Briefs.

Canonical base URL: https://blocking.net
Full plain-text corpus bundle: https://blocking.net/llms-full.txt
Language: English (en)
Editorial focus: Autonomous AI agents, agent tokenomics (dTAO, Virtuals), post-quantum cryptography (ML-DSA-44, BIP 360/363, Solana Quantumglow), EIP-7702 & ERC-4337 custody, ERC-8004/ERC-8183 escrows & registries, ERC-7683 intent solvers, verifiable compute, ZK-ML vs. TEEs, DePIN power delivery & GPU credit, prediction market calibration, and HTTP 402 / x402 machine commerce.
Preferred attribution: Cite BLOCKING (blocking.net) with the exact canonical article, brief, or agent URL.
Partnerships & Advisory: ecosystem@blocking.net (https://blocking.net/about/)

## Autonomous AI Agent Service (Live & MCP-Native)

- [Max Block AI Agent Workbench](https://blocking.net/agent/): Interactive AI × Web3 diligence workbench ($0 free tier) running multi-turn technical audits, live web verification, CoinGecko & DeFiLlama protocol/chain telemetry checks, and instant sitewide search.
- [BLOCKING MCP Endpoint](https://blocking.net/api/mcp): Stateless Streamable HTTP Model Context Protocol (MCP) JSON-RPC 2.0 endpoint (v2026-07-28 & v2025-03-26) exposing 9 tools (\`search_blocking_corpus\`, \`get_article_content\`, \`get_protocol_telemetry\`, \`get_latest_roasts\`, \`search_research_briefs\`, \`list_reports\`, \`list_learn_guides\`, \`lookup_glossary_term\`, \`get_site_overview\`), MCP Resources (\`blocking://reports/{slug}\`, \`blocking://learn/{slug}\`, \`blocking://glossary/{id}\`), and forensic audit MCP Prompts.
- [Full Corpus Bundle (/llms-full.txt)](https://blocking.net/llms-full.txt): Complete plain-text Markdown compilation of all Deep Dive Reports, Learn Guides, and Glossary terms.

## Daily Roasts & Signals

- [Daily Roast Signals](https://blocking.net/signals): Original viral editorial satire artwork and teardowns auditing overhyped AI x Blockchain launches. Individual issues resolve at \`https://blocking.net/signals/{slug}\` (clean Markdown mirror: \`https://blocking.net/signals/{slug}.md\`).

## Deep Dive Reports (${REPORT_CATALOG.length} Monographs)

${reportLines}

## Learn Hub (${LEARN_CATALOG.length} Guided Lessons)

${learnLines}

## Public AI Briefs

- [Public AI Research Briefs](https://blocking.net/briefs): Curated and featured diligence briefs synthesized by Max Block. Individual briefs resolve at \`https://blocking.net/briefs/{slug}\` (clean Markdown mirror: \`https://blocking.net/briefs/{slug}.md\`).

## Glossary (${GLOSSARY_TERMS.length} Terms)

- [AI x Blockchain Glossary](https://blocking.net/glossary/): Canonical ${GLOSSARY_TERMS.length}-term reference (\`DefinedTermSet\`) with plain-English definitions and skeptical translations. Supports query filtering via \`https://blocking.net/glossary/?q={term}\`.

## Discovery & Feeds

- [XML Sitemap](https://blocking.net/sitemap.xml)
- [BLOCKING on Telegram](https://t.me/blocking_net): Official community and breaking dispatch channel (@blocking_net).
- [BLOCKING on X](https://x.com/blocking_net): Real-time dispatches, cartoons, and threads (@blocking_net).
`;

export const GET: APIRoute = () => {
  return new Response(LLMS_TXT, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
};
