export const prerender = true;

import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection } from 'astro:content';
import { formatReportFullMarkdown } from '../../lib/clean-markdown';

export const getStaticPaths: GetStaticPaths = async () => {
  const reports = await getCollection('reports');
  return reports.map((entry) => ({
    params: { slug: entry.id.replace(/\.mdx?$/i, '') },
    props: { data: entry.data, body: entry.body ?? '' },
  }));
};

export const GET: APIRoute = ({ params, props }) => {
  const slug = params.slug || '';
  const md = formatReportFullMarkdown(slug, props.data, props.body);
  return new Response(md, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'x-robots-tag': 'noindex',
      'cache-control': 'public, max-age=3600',
    },
  });
};
