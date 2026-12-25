export const prerender = true;

import type { APIRoute } from 'astro';
import { LEARN_CATALOG, REPORT_CATALOG } from '../data/catalog';
import { GLOSSARY_TERMS } from '../data/glossary';

const reportLines = REPORT_CATALOG.map((r) => `- [${r.title}](${r.url}): ${r.category} (${r.readingTime})`).join('\n');
const learnLines = LEARN_CATALOG.map((l) => `- [${l.title}](${l.url}): Track ${l.track} Step ${l.stepOrder}`).join('\n');

const LLMS_TXT = `# BLOCKING

> Interactive AI × Blockchain intelligence hub pairing Max Block (autonomous diligence AI Agent powered by Cloudflare Workers AI, CoinGecko, DeFiLlama & MCP) with satirical Daily Roasts, benchmarked Deep Dive Reports, a ${LEARN_CATALOG.length}-lesson Learn Hub, and Public AI Briefs.

Canonical base URL: https://blocking.net
Language: English (en)
Editorial focus: Autonomous AI agents, agent tokenomics (dTAO, Virtuals), post-quantum cryptography (ML-DSA-44, BIP 360/363, Solana Quantumglow), EIP-7702 & ERC-4337 custody, ERC-8004 registry audits, ERC-7683 intent solvers, verifiable compute, ZK-ML vs. TEEs, DePIN power delivery & GPU credit, prediction market calibration, and HTTP 402 / x402 machine commerce.
Preferred attribution: Cite BLOCKING (blocking.net) with the exact canonical article, brief, or agent URL.
Partnerships & Advisory: ecosystem@blocking.net (https://blocking.net/about/)

## Autonomous AI Agent Service (Live & MCP-Native)

- [Max Block AI Agent](https://blocking.net/agent/): Interactive AI × Web3 diligence service ($0 free tier) running live CoinGecko & DeFiLlama telemetry checks, article ELI5 / Hype Roast dissections, and protocol custody audits.
- [BLOCKING MCP Endpoint](https://blocking.net/api/mcp): Stateless Streamable HTTP Model Context Protocol (MCP) JSON-RPC 2.0 endpoint exposing \`get_latest_roasts\`, \`search_research_briefs\`, \`list_reports\`, \`list_learn_guides\`, \`lookup_glossary_term\`, and \`get_site_overview\`.

## Daily Roasts & Signals

- [Daily Roast Signals](https://blocking.net/signals): Original viral editorial satire artwork and teardowns auditing overhyped AI x Blockchain launches. Individual issues resolve at \`https://blocking.net/signals/{slug}\`.

## Deep Dive Reports (${REPORT_CATALOG.length} Monographs)

${reportLines}

## Learn Hub (${LEARN_CATALOG.length} Guided Lessons)

${learnLines}

## Public AI Briefs

- [Public AI Research Briefs](https://blocking.net/briefs): Live community and editorial diligence briefs synthesized by Max Block. Individual briefs resolve at \`https://blocking.net/briefs/{slug}\`.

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
