export const SITE_URL = 'https://blocking.net';

const SSR_PREFIXES = ['/signals', '/briefs', '/admin'];

/**
 * Normalize every site URL to its exact HTTP 200 canonical form (avoiding Cloudflare auto-trailing-slash 307s).
 */
export function toCanonicalUrl(inputPath: string): string {
  let pathname = inputPath;
  if (inputPath.startsWith('http://') || inputPath.startsWith('https://')) {
    try {
      pathname = new URL(inputPath).pathname;
    } catch {
      pathname = '/';
    }
  }
  const clean = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  if (clean === '/') return `${SITE_URL}/`;
  const isSsr = SSR_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
  return isSsr ? `${SITE_URL}${clean}` : `${SITE_URL}${clean}/`;
}

export const ORG_ENTITY = {
  '@type': 'NewsMediaOrganization',
  '@id': `${SITE_URL}/#organization`,
  name: 'BLOCKING',
  url: `${SITE_URL}/`,
  logo: {
    '@type': 'ImageObject',
    '@id': `${SITE_URL}/#logo`,
    url: `${SITE_URL}/logo-512.png`,
    contentUrl: `${SITE_URL}/logo-512.png`,
    width: 512,
    height: 512,
    caption: 'BLOCKING',
  },
  image: `${SITE_URL}/og-default.png`,
  sameAs: ['https://t.me/blocking_net', 'https://x.com/blocking_net'],
  description:
    'AI × Blockchain intelligence hub combining Max Block autonomous protocol diligence and MCP tooling with satirical dispatches, benchmarked research monographs, and structured learning paths.',
  makesOffer: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
    itemOffered: { '@id': `${SITE_URL}/agent/#service` },
  },
};

export const AGENT_WEBAPP_ENTITY = {
  '@type': ['WebApplication', 'SoftwareApplication'],
  '@id': `${SITE_URL}/agent/#app`,
  name: 'Max Block Autonomous AI Agent',
  url: `${SITE_URL}/agent/`,
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Web, Model Context Protocol (MCP JSON-RPC 2.0)',
  isAccessibleForFree: true,
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
  provider: { '@id': `${SITE_URL}/#organization` },
  featureList: [
    'Live CoinGecko & DeFiLlama Protocol Telemetry Synthesis',
    'On-Demand AI × Web3 Tokenomics & Custody Due Diligence Briefs',
    'Inline Article ELI5, Hype Roast & Protocol Stack Dissection',
    'Stateless Model Context Protocol (MCP) JSON-RPC 2.0 Endpoint at /api/mcp',
  ],
};

export const AGENT_SERVICE_ENTITY = {
  '@type': 'Service',
  '@id': `${SITE_URL}/agent/#service`,
  name: 'Max Block AI Protocol Due Diligence & MCP Service',
  serviceType: 'Autonomous AI × Blockchain Research & Protocol Auditing',
  url: `${SITE_URL}/agent/`,
  provider: { '@id': `${SITE_URL}/#organization` },
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
    availability: 'https://schema.org/InStock',
  },
};

export const WEBSITE_ENTITY = {
  '@type': 'WebSite',
  '@id': `${SITE_URL}/#website`,
  name: 'BLOCKING',
  url: `${SITE_URL}/`,
  publisher: { '@id': `${SITE_URL}/#organization` },
  potentialAction: {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: `${SITE_URL}/glossary/?q={search_term_string}`,
    },
    'query-input': 'required name=search_term_string',
  },
};

export function buildBreadcrumbList(items: Array<{ name: string; url: string }>) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildDefinedTermRefs(
  ids: string[],
  glossaryTerms: ReadonlyArray<{ id: string; term: string }>
) {
  const byId = new Map(glossaryTerms.map((t) => [t.id, t]));
  return ids
    .map((id) => byId.get(id))
    .filter((t): t is { id: string; term: string } => Boolean(t))
    .map((t) => ({
      '@type': 'DefinedTerm',
      '@id': `${SITE_URL}/glossary/#${t.id}`,
      name: t.term,
      url: `${SITE_URL}/glossary/#${t.id}`,
      inDefinedTermSet: `${SITE_URL}/glossary/`,
    }));
}
