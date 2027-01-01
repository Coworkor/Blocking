export const prerender = false;

import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { formatBriefCleanMarkdown } from '../../server/content/markdown';
import { getBriefBySlug } from '../../server/db/content';

export const GET: APIRoute = async ({ params }) => {
  const db = (env as { DB?: D1Database }).DB;
  const slug = (params.slug || '').replace(/\.md$/i, '');
  if (!db || !slug) {
    return new Response('Not found', { status: 404 });
  }
  const brief = await getBriefBySlug(db, slug, false);
  if (!brief) {
    return new Response('Not found', { status: 404 });
  }
  return new Response(formatBriefCleanMarkdown(brief), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'x-robots-tag': brief.isListed ? 'noindex' : 'noindex, nofollow',
      'cache-control': brief.isListed
        ? 'public, s-maxage=300, stale-while-revalidate=600'
        : 'private, no-store',
    },
  });
};
