export const prerender = true;

import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { buildStaticSearchEntryFromMdx } from '../lib/clean-markdown';

const TRACK_ORDER: Record<string, number> = { beginner: 1, builder: 2, skeptic: 3 };

export const GET: APIRoute = async () => {
  const [reportsRaw, learnRaw] = await Promise.all([
    getCollection('reports'),
    getCollection('learn'),
  ]);

  const reportEntries = reportsRaw
    .map((entry) =>
      buildStaticSearchEntryFromMdx('report', entry.id.replace(/\.mdx?$/i, ''), entry.data, entry.body ?? '')
    )
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));

  const learnEntries = learnRaw
    .map((entry) =>
      buildStaticSearchEntryFromMdx('learn', entry.id.replace(/\.mdx?$/i, ''), entry.data, entry.body ?? '')
    )
    .sort((a, b) => {
      const tc = (TRACK_ORDER[a.track ?? ''] ?? 99) - (TRACK_ORDER[b.track ?? ''] ?? 99);
      if (tc !== 0) return tc;
      return (a.stepOrder ?? 0) - (b.stepOrder ?? 0) || a.slug.localeCompare(b.slug);
    });

  return new Response(JSON.stringify([...reportEntries, ...learnEntries]), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-robots-tag': 'noindex',
      'cache-control': 'public, max-age=3600',
    },
  });
};
