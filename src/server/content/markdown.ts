import {
  formatLearnFullMarkdown,
  formatReportFullMarkdown,
  parseMdxFrontmatter,
} from '../../lib/clean-markdown';
import { isSafeHttpsUrl } from '../security/crypto';
import type { AppBindings, ResearchBriefRecord, RoastSignalRecord } from '../types';

const SITE_ORIGIN = 'https://blocking.net';

export function formatRoastCleanMarkdown(roast: RoastSignalRecord): string {
  const safeSources = (roast.sourceXUrls ?? []).filter(isSafeHttpsUrl);
  const lines = [
    `# ${roast.title}`,
    '',
    `- **Collection:** BLOCKING Daily Roast & Signal`,
    `- **Issue / Tag:** ${roast.kicker}`,
    `- **Verdict Stamp:** ${roast.verdictStamp}`,
    `- **X Heat Index:** ${roast.xHeatScore}/100`,
    `- **Published:** ${roast.publishedAt.slice(0, 10)}`,
    `- **Canonical URL:** ${SITE_ORIGIN}/signals/${roast.slug}`,
    '',
    ...(roast.caption ? [`> “${roast.caption}”`, ''] : []),
    '---',
    '',
    roast.roastBody.trim(),
    '',
  ];
  if (safeSources.length > 0) {
    lines.push('## Primary Sources & References', '');
    for (const url of safeSources) {
      lines.push(`- ${url}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function formatBriefCleanMarkdown(brief: ResearchBriefRecord): string {
  const telemetry = brief.telemetry as {
    provider?: string;
    tier?: string;
    fetchedAt?: string;
    sources?: string[];
    webCitations?: Array<{ title?: string; url?: string }>;
    matchedAssets?: Array<{
      name?: string;
      symbol?: string;
      priceUsd?: number | null;
      marketCapUsd?: number | null;
      fdvUsd?: number | null;
      circulatingPct?: number | null;
    }>;
    matchedProtocols?: Array<{
      name?: string;
      tvlUsd?: number;
      category?: string | null;
    }>;
    matchedChain?: string;
    matchedChainTvlUsd?: number;
  };

  const lines = [
    `# ${brief.query}`,
    '',
    `- **Collection:** BLOCKING AI Research Brief`,
    `- **Topic Tag:** ${brief.topicTag}`,
    `- **Verdict:** ${brief.verdictBadge}`,
    `- **Conviction Estimate:** ${brief.xSentimentScore}/100`,
    `- **Visibility:** ${brief.isListed ? 'Featured Public Brief' : 'Unlisted Share Link'}`,
    `- **Published:** ${brief.createdAt.slice(0, 10)}`,
    `- **Canonical URL:** ${SITE_ORIGIN}/briefs/${brief.slug}`,
    ...(telemetry.provider
      ? [`- **Engine:** ${telemetry.tier ? `${telemetry.tier.toUpperCase()} · ` : ''}${telemetry.provider}`]
      : []),
    ...(telemetry.fetchedAt ? [`- **Telemetry Fetched:** ${telemetry.fetchedAt}`] : []),
    '',
  ];

  if (Array.isArray(telemetry.matchedAssets) && telemetry.matchedAssets.length > 0) {
    lines.push('## Live CoinGecko Market Telemetry', '');
    for (const a of telemetry.matchedAssets) {
      const parts = [
        `**${a.name ?? ''} (${a.symbol ?? ''})**`,
        typeof a.priceUsd === 'number' ? `Price: $${a.priceUsd.toLocaleString()}` : '',
        typeof a.marketCapUsd === 'number' ? `MCap: $${Math.round(a.marketCapUsd / 1e6).toLocaleString()}M` : '',
        typeof a.fdvUsd === 'number' ? `FDV: $${Math.round(a.fdvUsd / 1e6).toLocaleString()}M` : '',
        typeof a.circulatingPct === 'number' ? `Float: ${a.circulatingPct}%` : '',
      ].filter(Boolean);
      lines.push(`- ${parts.join(' | ')}`);
    }
    lines.push('');
  }

  if (
    (Array.isArray(telemetry.matchedProtocols) && telemetry.matchedProtocols.length > 0) ||
    (telemetry.matchedChain && typeof telemetry.matchedChainTvlUsd === 'number')
  ) {
    lines.push('## DeFiLlama TVL Telemetry', '');
    for (const p of telemetry.matchedProtocols ?? []) {
      if (p.name && typeof p.tvlUsd === 'number') {
        lines.push(`- **${p.name}:** $${Math.round(p.tvlUsd / 1e6).toLocaleString()}M TVL`);
      }
    }
    if (telemetry.matchedChain && typeof telemetry.matchedChainTvlUsd === 'number') {
      lines.push(`- **Chain (${telemetry.matchedChain}):** $${Math.round(telemetry.matchedChainTvlUsd / 1e6).toLocaleString()}M TVL`);
    }
    lines.push('');
  }

  if (brief.keyRisks.length > 0) {
    lines.push('## Critical Risk Matrix', '');
    for (const risk of brief.keyRisks) {
      lines.push(`- ${risk}`);
    }
    lines.push('');
  }

  lines.push('---', '', brief.summaryMd.trim(), '');

  const verifiedCitations = (telemetry.webCitations ?? []).filter(
    (c): c is { title?: string; url: string } => Boolean(c?.url && isSafeHttpsUrl(c.url))
  );
  if (verifiedCitations.length > 0) {
    lines.push('## Verified Primary Web Sources', '');
    for (const c of verifiedCitations) {
      const label = (c.title || c.url).replace(/[\[\]]/g, '').trim();
      lines.push(`- [${label}](${c.url})`);
    }
    lines.push('');
  }

  if (Array.isArray(telemetry.sources) && telemetry.sources.length > 0) {
    lines.push(`_Sources: ${telemetry.sources.join(' · ')}_`, '');
  }

  return lines.join('\n');
}

/**
 * Fetches clean Markdown for a static Report or Learn guide WITHOUT bundling MDX prose into the Worker:
 * - Production Worker (`env?.ASSETS` present): reads prerendered `/${dir}/${slug}.md` from static assets.
 * - Node CLI / unit tests (`!env?.ASSETS`): reads `src/content/${dir}/${slug}.mdx` directly via `node:fs`.
 */
export async function getCleanArticleMarkdown(opts: {
  collection: 'report' | 'learn';
  slug: string;
  env?: Partial<AppBindings>;
  origin?: string;
}): Promise<string | null> {
  const cleanSlug = opts.slug.replace(/\.md$/i, '').trim();
  if (!cleanSlug || !/^[a-z0-9-]+$/i.test(cleanSlug)) return null;
  const dir = opts.collection === 'report' ? 'reports' : 'learn';

  if (opts.env?.ASSETS) {
    const assetOrigin = opts.origin || opts.env.SITE_URL || SITE_ORIGIN;
    const res = await opts.env.ASSETS.fetch(new URL(`/${dir}/${cleanSlug}.md`, assetOrigin)).catch(
      () => null
    );
    if (res && res.ok) {
      return await res.text();
    }
    return null;
  }

  // Guarded Node CLI fallback (`hono request`, `node --test`) — 0 bytes bundled into Workers
  try {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const filePath = path.join(process.cwd(), 'src', 'content', dir, `${cleanSlug}.mdx`);
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const { data, body } = parseMdxFrontmatter(raw);
    return opts.collection === 'report'
      ? formatReportFullMarkdown(cleanSlug, data, body)
      : formatLearnFullMarkdown(cleanSlug, data, body);
  } catch {
    return null;
  }
}
