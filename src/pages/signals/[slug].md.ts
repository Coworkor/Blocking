export const prerender = false;

import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { resolveLegacySignalTarget } from '../../lib/signals';
import { formatRoastCleanMarkdown } from '../../server/content/markdown';
import { getRoastBySlug } from '../../server/db/content';

export const GET: APIRoute = async ({ params, redirect }) => {
  const slug = (params.slug || '').replace(/\.md$/i, '');
  const legacyTarget = resolveLegacySignalTarget(slug);
  if (legacyTarget) {
    return redirect(`/signals/${legacyTarget}.md`, 301);
  }

  const db = (env as { DB?: D1Database }).DB;
  if (!db || !slug) {
    return new Response('Not found', { status: 404 });
  }
  const roast = await getRoastBySlug(db, slug, false);
  if (!roast) {
    return new Response('Not found', { status: 404 });
  }
  return new Response(formatRoastCleanMarkdown(roast), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'x-robots-tag': 'noindex',
      'cache-control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
};
