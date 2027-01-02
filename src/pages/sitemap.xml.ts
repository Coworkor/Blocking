export const prerender = false;

import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { LEARN_CATALOG, REPORT_CATALOG } from '../data/catalog';
import { listPublicBriefs, listRoastSignals } from '../server/db/client';

export const GET: APIRoute = async () => {
  const db = (env as { DB?: D1Database }).DB;
  const [roasts, briefs] = await Promise.all([
    db ? listRoastSignals(db, 500) : Promise.resolve([]),
    db ? listPublicBriefs(db, 500) : Promise.resolve([]),
  ]);

  const latestLearnDate = LEARN_CATALOG.reduce(
    (max, item) => (item.publishedAt && item.publishedAt > max ? item.publishedAt : max),
    '2026-12-16'
  );
  const latestReportDate = REPORT_CATALOG[0]?.publishedAt || '2026-12-16';
  const latestSiteDate = latestReportDate > latestLearnDate ? latestReportDate : latestLearnDate;

  const entries: Array<{ loc: string; lastmod: string }> = [
    { loc: 'https://blocking.net/', lastmod: latestSiteDate },
    { loc: 'https://blocking.net/agent/', lastmod: latestSiteDate },
    { loc: 'https://blocking.net/signals', lastmod: roasts[0]?.publishedAt.slice(0, 10) || latestSiteDate },
    { loc: 'https://blocking.net/reports/', lastmod: latestReportDate },
    { loc: 'https://blocking.net/learn/', lastmod: latestLearnDate },
    { loc: 'https://blocking.net/glossary/', lastmod: latestSiteDate },
    { loc: 'https://blocking.net/briefs', lastmod: briefs[0]?.createdAt.slice(0, 10) || latestSiteDate },
    { loc: 'https://blocking.net/about/', lastmod: latestSiteDate },
    ...REPORT_CATALOG.map((r) => ({ loc: r.url, lastmod: r.publishedAt })),
    ...LEARN_CATALOG.map((l) => ({ loc: l.url, lastmod: l.publishedAt ?? '2026-12-16' })),
    ...roasts.map((r) => ({ loc: `https://blocking.net/signals/${r.slug}`, lastmod: r.publishedAt.slice(0, 10) })),
    ...briefs.map((b) => ({ loc: `https://blocking.net/briefs/${b.slug}`, lastmod: b.createdAt.slice(0, 10) })),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=1800',
    },
  });
};
