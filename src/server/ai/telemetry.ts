import { searchBlockingCorpus } from '../content/search';
import type { AppBindings } from '../types';
import { composeAbortSignal } from './sse';

export interface AssetTelemetryItem {
  id: string;
  name: string;
  symbol: string;
  marketCapRank: number | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  fdvToMcapRatio: number | null;
  change24hPct: number | null;
  circulatingPct: number | null;
}

export interface ProtocolTelemetryItem {
  name: string;
  slug: string;
  symbol: string | null;
  category: string | null;
  tvlUsd: number;
  change7dPct: number | null;
  chains: string[];
}

export interface InternalArticleRef {
  type: string;
  title: string;
  url: string;
  category: string;
}

const MAX_COINGECKO_RANK = 500;

/**
 * Curated slug aliases for top AI x Web3 and major DeFi protocols so `/tvl/{slug}`
 * (<30B) works accurately without ever fetching the 10-11MB `/protocols` JSON in a Worker.
 */
export const PROTOCOL_SLUG_ALIASES: Readonly<Record<string, { slug: string; label: string }>> = {
  aave: { slug: 'aave-v3', label: 'Aave V3' },
  'aave v3': { slug: 'aave-v3', label: 'Aave V3' },
  uniswap: { slug: 'uniswap-v3', label: 'Uniswap V3' },
  'uniswap v3': { slug: 'uniswap-v3', label: 'Uniswap V3' },
  curve: { slug: 'curve-dex', label: 'Curve' },
  sky: { slug: 'sky-lending', label: 'Sky' },
  maker: { slug: 'makerdao', label: 'MakerDAO' },
  makerdao: { slug: 'makerdao', label: 'MakerDAO' },
  pancakeswap: { slug: 'pancakeswap-amm', label: 'PancakeSwap' },
  eigenlayer: { slug: 'eigenlayer', label: 'EigenLayer' },
  eigen: { slug: 'eigenlayer', label: 'EigenLayer' },
  ethena: { slug: 'ethena-usde', label: 'Ethena' },
  lido: { slug: 'lido', label: 'Lido' },
  pendle: { slug: 'pendle', label: 'Pendle' },
  morpho: { slug: 'morpho', label: 'Morpho' },
  hyperliquid: { slug: 'hyperliquid-bridge', label: 'Hyperliquid' },
  jito: { slug: 'jito', label: 'Jito' },
  kamino: { slug: 'kamino-lending', label: 'Kamino' },
  raydium: { slug: 'raydium-amm', label: 'Raydium' },
  jupiter: { slug: 'jupiter-perpetual-exchange', label: 'Jupiter' },
  compound: { slug: 'compound-v3', label: 'Compound V3' },
  spark: { slug: 'spark', label: 'Spark' },
  fluid: { slug: 'fluid-lending', label: 'Fluid' },
  virtuals: { slug: 'virtuals-protocol', label: 'Virtuals Protocol' },
  'virtuals protocol': { slug: 'virtuals-protocol', label: 'Virtuals Protocol' },
  bittensor: { slug: 'bittensor', label: 'Bittensor' },
  tao: { slug: 'bittensor', label: 'Bittensor' },
  akash: { slug: 'akash', label: 'Akash' },
  render: { slug: 'render-network', label: 'Render' },
  io: { slug: 'io-net', label: 'io.net' },
  'io.net': { slug: 'io-net', label: 'io.net' },
  ionet: { slug: 'io-net', label: 'io.net' },
  grass: { slug: 'grass', label: 'Grass' },
  aethir: { slug: 'aethir', label: 'Aethir' },
  ritual: { slug: 'ritual', label: 'Ritual' },
  sentient: { slug: 'sentient', label: 'Sentient' },
  story: { slug: 'story-protocol', label: 'Story Protocol' },
  autonolas: { slug: 'autonolas', label: 'Autonolas' },
  olas: { slug: 'autonolas', label: 'Autonolas' },
  babylon: { slug: 'babylon-protocol', label: 'Babylon' },
  symbiotic: { slug: 'symbiotic', label: 'Symbiotic' },
  etherfi: { slug: 'ether.fi-stake', label: 'ether.fi' },
  'ether.fi': { slug: 'ether.fi-stake', label: 'ether.fi' },
  renzo: { slug: 'renzo', label: 'Renzo' },
  gmx: { slug: 'gmx-v2-perps', label: 'GMX V2' },
  dydx: { slug: 'dydx-v4', label: 'dYdX V4' },
  polymarket: { slug: 'polymarket', label: 'Polymarket' },
  aerodrome: { slug: 'aerodrome-slipstream', label: 'Aerodrome' },
  velodrome: { slug: 'velodrome-v2', label: 'Velodrome' },
  drift: { slug: 'drift-trade', label: 'Drift' },
  sanctum: { slug: 'sanctum-infinity', label: 'Sanctum' },
  marinade: { slug: 'marinade-liquid-staking', label: 'Marinade' },
  maple: { slug: 'maple', label: 'Maple' },
  ondo: { slug: 'ondo-yield-assets', label: 'Ondo' },
  plume: { slug: 'plume-network', label: 'Plume' },
  berachain: { slug: 'berachain-hub', label: 'Berachain' },
  solana: { slug: 'solana', label: 'Solana' },
  optimism: { slug: 'optimism', label: 'Optimism' },
  arbitrum: { slug: 'arbitrum', label: 'Arbitrum' },
};

/**
 * Common English words that collide with DeFiLlama chain names (`"base layer"`, `"near-term"`,
 * `"inference mode"`, `"cash flow"`, `"core architecture"`). Only match these chains when
 * explicitly paired with blockchain context.
 */
const AMBIGUOUS_CHAIN_NAMES = new Set([
  'base', 'near', 'mode', 'flow', 'core', 'fuel', 'mint', 'root', 'scroll', 'blast',
  'pulse', 'flare', 'hyper', 'linea', 'sonic', 'beam', 'zero', 'edge', 'prime', 'oasis',
  'harmony', 'fuse', 'meter', 'step', 'nova', 'aura', 'loop', 'move', 'link', 'wave',
]);

const QUERY_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'about', 'what', 'how', 'why', 'does', 'will', 'can', 'are',
  'protocol', 'token', 'tokens', 'project', 'projects', 'crypto', 'blockchain', 'analysis',
  'research', 'brief', 'economics', 'subnet', 'emissions', 'staking', 'versus', 'vs', 'into',
  'from', 'that', 'this', 'audit', 'compare', 'comparing', 'review', 'evaluate', 'explain',
  'risks', 'risk', 'security', 'model', 'models', 'agent', 'agents', 'tokenomics', 'price',
  'tvl', 'revenue', 'yield', 'defi', 'depin', 'chain', 'network', 'deep', 'dive', 'latest',
  'tee', 'zkml', 'zktls', 'fhe', 'mpc', 'zkp', 'rollup', 'rollups', 'restaking', 'compute',
  'inference', 'training', 'gpu', 'gpus', 'x402', 'mcp', 'a2a', 'layer', 'stack', 'wallet',
  'custody', 'hardware', 'proof', 'proofs', 'market', 'markets', 'stablecoin', 'stablecoins',
]);

const LOCAL_FALLBACK_CACHE = new Map<string, { expiresAt: number; data: unknown; isNull?: boolean }>();
const MAX_LOCAL_CACHE_ENTRIES = 64;

const NEGATIVE_SENTINEL = { __blockingNegCache: true } as const;

async function fetchEdgeCachedJson<T>(
  url: string,
  ttlSeconds: number,
  opts?: {
    negativeTtlSeconds?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    waitUntil?: (p: Promise<unknown>) => void;
  }
): Promise<T | null> {
  const negTtl = opts?.negativeTtlSeconds ?? 600;
  const timeoutMs = opts?.timeoutMs ?? 3800;
  const cacheStorage = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheKeyReq = new Request(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (cacheStorage) {
    const cached = await cacheStorage.match(cacheKeyReq).catch(() => null);
    if (cached) {
      if (cached.headers.get('x-blocking-neg') === '1') return null;
      return (await cached.json().catch(() => null)) as T | null;
    }
  } else {
    const mem = LOCAL_FALLBACK_CACHE.get(url);
    if (mem && mem.expiresAt > Date.now()) {
      return mem.isNull ? null : (mem.data as T);
    }
  }

  const writeCache = (body: string | null, ttl: number, isNegative: boolean) => {
    if (cacheStorage) {
      const putPromise = cacheStorage
        .put(
          cacheKeyReq,
          new Response(body ?? JSON.stringify(NEGATIVE_SENTINEL), {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': `public, max-age=${ttl}`,
              ...(isNegative ? { 'x-blocking-neg': '1' } : {}),
            },
          })
        )
        .catch(() => undefined);
      if (opts?.waitUntil) opts.waitUntil(putPromise);
      else void putPromise;
    } else {
      if (LOCAL_FALLBACK_CACHE.size >= MAX_LOCAL_CACHE_ENTRIES) {
        const oldestKey = LOCAL_FALLBACK_CACHE.keys().next().value;
        if (oldestKey) LOCAL_FALLBACK_CACHE.delete(oldestKey);
      }
      LOCAL_FALLBACK_CACHE.set(url, {
        expiresAt: Date.now() + ttl * 1000,
        data: body ? JSON.parse(body) : null,
        isNull: isNegative,
      });
    }
  };

  const { signal, cleanup } = composeAbortSignal(timeoutMs, opts?.signal);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'blocking.net-agent/2.0',
      },
      signal,
    });
    if (!res.ok) {
      // Negative-cache 400/404 for 10min, 429/5xx for 60s to avoid hammering upstreams
      const negDuration = res.status === 429 || res.status >= 500 ? 60 : negTtl;
      writeCache(null, negDuration, true);
      return null;
    }
    const text = await res.text();
    const parsed = JSON.parse(text) as T;
    writeCache(text, ttlSeconds, false);
    return parsed;
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

export function extractHeuristicEntities(query: string, explicitEntities?: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const addCandidate = (raw: string) => {
    const cleaned = raw.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '').trim();
    if (cleaned.length < 2 || cleaned.length > 42) return;
    const lower = cleaned.toLowerCase();
    if (QUERY_STOP_WORDS.has(lower)) return;
    if (/^(?:eip|erc|bip|rip|sip|sec)-\d+$/i.test(cleaned)) return;
    if (seen.has(lower)) return;
    seen.add(lower);
    out.push(cleaned);
  };

  for (const e of explicitEntities ?? []) {
    if (typeof e === 'string') addCandidate(e);
  }

  const segments = query.split(/\b(?:vs\.?|versus|compared\s+to|against|or)\b|[,/&+]/i);
  for (const seg of segments) {
    const words = seg
      .replace(/[^a-zA-Z0-9\s.-]/g, ' ')
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2 && !QUERY_STOP_WORDS.has(w.toLowerCase()));
    if (words.length > 0) {
      addCandidate(words[0]);
      if (words.length >= 2 && /^[A-Z]/.test(words[0]) && /^[A-Z]/.test(words[1])) {
        addCandidate(`${words[0]} ${words[1]}`);
      }
    }
  }

  return out.slice(0, 3);
}

export function matchChainFromQuery(
  queryLower: string,
  chains: Array<{ name: string; tvl: number; tokenSymbol?: string }>
): { name: string; tvlUsd: number } | null {
  for (const c of chains) {
    const nameLower = String(c.name || '').toLowerCase();
    if (!nameLower || nameLower.length < 3) continue;
    const escaped = nameLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wholeWord = new RegExp(`\\b${escaped}\\b`, 'i');

    if (AMBIGUOUS_CHAIN_NAMES.has(nameLower)) {
      const contextual = new RegExp(
        `\\b${escaped}\\s+(?:chain|network|l2|l1|protocol|mainnet|ecosystem|rollup|tvl|defi)\\b`,
        'i'
      );
      if (contextual.test(queryLower)) {
        return { name: c.name, tvlUsd: Math.round(c.tvl) };
      }
      continue;
    }

    if (wholeWord.test(queryLower)) {
      return { name: c.name, tvlUsd: Math.round(c.tvl) };
    }
  }
  return null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isAcceptableCoinMatch(
  coin: { id: string; name: string; symbol: string; market_cap_rank?: number | null },
  keyword: string
): boolean {
  const rank = coin.market_cap_rank;
  if (typeof rank !== 'number' || !Number.isFinite(rank) || rank > MAX_COINGECKO_RANK) {
    return false;
  }
  const kw = keyword.toLowerCase().trim();
  if (!kw) return false;
  const sym = coin.symbol.toLowerCase().trim();
  const name = coin.name.toLowerCase().trim();
  if (sym === kw || name === kw) return true;
  if (kw.length >= 3) {
    const kwWord = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(kw)}(?:[^a-z0-9]|$)`, 'i');
    if (kwWord.test(name)) return true;
  }
  if (sym.length >= 3) {
    const symWord = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(sym)}(?:[^a-z0-9]|$)`, 'i');
    if (symWord.test(kw)) return true;
  }
  return false;
}

async function resolveCoinGeckoIds(
  entities: string[],
  fetchOpts: { signal?: AbortSignal; waitUntil?: (p: Promise<unknown>) => void }
): Promise<Array<{ id: string; name: string; symbol: string; marketCapRank: number | null }>> {
  const searches = await Promise.all(
    entities.map(async (ent) => {
      const kw = ent.toLowerCase().trim();
      const searchUrl = `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(kw)}`;
      const data = await fetchEdgeCachedJson<{
        coins?: Array<{ id: string; name: string; symbol: string; market_cap_rank?: number | null }>;
      }>(searchUrl, 300, { negativeTtlSeconds: 300, ...fetchOpts });
      const matched = (data?.coins ?? []).find((c) => isAcceptableCoinMatch(c, kw));
      if (!matched) return null;
      return {
        id: matched.id,
        name: matched.name,
        symbol: matched.symbol,
        marketCapRank: matched.market_cap_rank ?? null,
      };
    })
  );

  const seen = new Set<string>();
  const out: Array<{ id: string; name: string; symbol: string; marketCapRank: number | null }> = [];
  for (const item of searches) {
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

async function fetchCoinGeckoAssetsBatched(
  entities: string[],
  fetchOpts: { signal?: AbortSignal; waitUntil?: (p: Promise<unknown>) => void }
): Promise<AssetTelemetryItem[]> {
  const resolved = await resolveCoinGeckoIds(entities, fetchOpts);
  if (resolved.length === 0) return [];

  const ids = resolved.map((r) => r.id).sort().join(',');
  const marketsUrl = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&price_change_percentage=24h`;
  const marketRows = await fetchEdgeCachedJson<
    Array<{
      id: string;
      name: string;
      symbol: string;
      market_cap_rank?: number | null;
      current_price?: number | null;
      market_cap?: number | null;
      fully_diluted_valuation?: number | null;
      price_change_percentage_24h?: number | null;
      circulating_supply?: number | null;
      total_supply?: number | null;
    }>
  >(marketsUrl, 300, { negativeTtlSeconds: 120, ...fetchOpts });

  const byId = new Map((marketRows ?? []).map((r) => [r.id, r]));

  return resolved.map((r) => {
    const md = byId.get(r.id);
    const marketCapUsd = typeof md?.market_cap === 'number' ? md.market_cap : null;
    const fdvUsd = typeof md?.fully_diluted_valuation === 'number' ? md.fully_diluted_valuation : null;
    const circulatingPct =
      md?.circulating_supply && md?.total_supply && md.total_supply > 0
        ? Number(((md.circulating_supply / md.total_supply) * 100).toFixed(1))
        : null;
    const fdvToMcapRatio =
      fdvUsd && marketCapUsd && marketCapUsd > 0
        ? Number((fdvUsd / marketCapUsd).toFixed(2))
        : null;

    return {
      id: r.id,
      name: md?.name ?? r.name,
      symbol: (md?.symbol ?? r.symbol).toUpperCase(),
      marketCapRank: md?.market_cap_rank ?? r.marketCapRank,
      priceUsd: typeof md?.current_price === 'number' ? md.current_price : null,
      marketCapUsd,
      fdvUsd,
      fdvToMcapRatio,
      change24hPct:
        typeof md?.price_change_percentage_24h === 'number'
          ? Number(md.price_change_percentage_24h.toFixed(2))
          : null,
      circulatingPct,
    };
  });
}

function buildProtocolSlugCandidates(entities: string[]): Array<{ slug: string; label: string }> {
  const out: Array<{ slug: string; label: string }> = [];
  const seen = new Set<string>();

  const push = (slug: string, label: string) => {
    const normalized = slug
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (normalized.length < 2 || seen.has(normalized)) return;
    seen.add(normalized);
    out.push({ slug: normalized, label });
  };

  for (const ent of entities) {
    if (out.length >= 4) break;
    const lower = ent.trim().toLowerCase();
    const alias = PROTOCOL_SLUG_ALIASES[lower];
    if (alias) {
      push(alias.slug, alias.label);
      continue;
    }
    const firstWord = lower.split(/\s+/)[0];
    const firstAlias = firstWord ? PROTOCOL_SLUG_ALIASES[firstWord] : undefined;
    if (firstAlias) {
      push(firstAlias.slug, firstAlias.label);
      continue;
    }
    push(lower, ent);
  }

  return out.slice(0, 4);
}

async function fetchDefiLlamaProtocolTvl(
  slug: string,
  label: string,
  fetchOpts: { signal?: AbortSignal; waitUntil?: (p: Promise<unknown>) => void }
): Promise<ProtocolTelemetryItem | null> {
  const url = `https://api.llama.fi/tvl/${encodeURIComponent(slug)}`;
  const tvl = await fetchEdgeCachedJson<number>(url, 1800, {
    negativeTtlSeconds: 600,
    timeoutMs: 3200,
    ...fetchOpts,
  });
  if (typeof tvl !== 'number' || !Number.isFinite(tvl) || tvl <= 0) return null;
  return {
    name: label,
    slug,
    symbol: null,
    category: null,
    tvlUsd: Math.round(tvl),
    change7dPct: null,
    chains: [],
  };
}

export async function fetchLiveTelemetry(
  query: string,
  opts: {
    entities?: string[];
    env?: Partial<AppBindings>;
    signal?: AbortSignal;
    waitUntil?: (p: Promise<unknown>) => void;
  } = {}
): Promise<Record<string, unknown>> {
  const entities = extractHeuristicEntities(query, opts.entities);
  const slugCandidates = buildProtocolSlugCandidates(entities);
  const qLower = query.toLowerCase();
  const sourcesUsed = new Set<string>();
  const fetchOpts = { signal: opts.signal, waitUntil: opts.waitUntil };

  const [cgRes, llamaProtocolsRes, llamaChainsRes, corpusRes] = await Promise.allSettled([
    fetchCoinGeckoAssetsBatched(entities, fetchOpts),
    Promise.all(slugCandidates.map((cand) => fetchDefiLlamaProtocolTvl(cand.slug, cand.label, fetchOpts))),
    fetchEdgeCachedJson<Array<{ name: string; tvl: number; tokenSymbol?: string }>>(
      'https://api.llama.fi/v2/chains',
      1800,
      { negativeTtlSeconds: 180, timeoutMs: 3800, ...fetchOpts }
    ),
    searchBlockingCorpus(opts.env, query, { limit: 4 }),
  ]);

  const matchedAssets = cgRes.status === 'fulfilled' ? cgRes.value : [];
  if (matchedAssets.length > 0) sourcesUsed.add('CoinGecko Markets API');

  const matchedProtocols: ProtocolTelemetryItem[] = [];
  const seenProtocolSlugs = new Set<string>();
  if (llamaProtocolsRes.status === 'fulfilled') {
    for (const item of llamaProtocolsRes.value) {
      if (item && !seenProtocolSlugs.has(item.slug)) {
        seenProtocolSlugs.add(item.slug);
        matchedProtocols.push(item);
      }
    }
    matchedProtocols.sort((a, b) => b.tvlUsd - a.tvlUsd);
    if (matchedProtocols.length > 0) sourcesUsed.add('DeFiLlama Protocols API');
  }

  let matchedChain: string | undefined;
  let matchedChainTvlUsd: number | undefined;
  if (llamaChainsRes.status === 'fulfilled' && Array.isArray(llamaChainsRes.value)) {
    const chainMatch = matchChainFromQuery(qLower, llamaChainsRes.value);
    if (chainMatch) {
      matchedChain = chainMatch.name;
      matchedChainTvlUsd = chainMatch.tvlUsd;
      sourcesUsed.add('DeFiLlama Chains API');
    }
  }

  const relatedInternal: InternalArticleRef[] =
    corpusRes.status === 'fulfilled'
      ? corpusRes.value
          .filter((h) => h.score >= 6)
          .slice(0, 4)
          .map((h) => ({ type: h.type, title: h.title, url: h.url, category: h.category }))
      : [];
  if (relatedInternal.length > 0) sourcesUsed.add('BLOCKING Research Corpus');

  return {
    fetchedAt: new Date().toISOString(),
    extractedEntities: entities,
    ...(matchedAssets[0] ? { matchedAsset: matchedAssets[0] } : {}),
    ...(matchedAssets.length > 0 ? { matchedAssets } : {}),
    ...(matchedProtocols.length > 0 ? { matchedProtocols: matchedProtocols.slice(0, 3) } : {}),
    ...(matchedChain ? { matchedChain, matchedChainTvlUsd } : {}),
    ...(relatedInternal.length > 0 ? { relatedBlockingCoverage: relatedInternal } : {}),
    sources: [...sourcesUsed],
  };
}
