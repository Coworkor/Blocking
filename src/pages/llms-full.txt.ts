export const prerender = true;

import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { GLOSSARY_TERMS } from '../data/glossary';
import { formatLearnFullMarkdown, formatReportFullMarkdown } from '../lib/clean-markdown';

const TRACK_ORDER: Record<string, number> = { beginner: 1, builder: 2, skeptic: 3 };

export const GET: APIRoute = async () => {
  const [reportsRaw, learnRaw] = await Promise.all([
    getCollection('reports'),
    getCollection('learn'),
  ]);

  const reports = reportsRaw
    .map((entry) => ({
      slug: entry.id.replace(/\.mdx?$/i, ''),
      data: entry.data,
      body: entry.body ?? '',
    }))
    .sort((a, b) => b.data.publishedAt.localeCompare(a.data.publishedAt) || a.slug.localeCompare(b.slug));

  const learn = learnRaw
    .map((entry) => ({
      slug: entry.id.replace(/\.mdx?$/i, ''),
      data: entry.data,
      body: entry.body ?? '',
    }))
    .sort((a, b) => {
      const tc = (TRACK_ORDER[a.data.track] ?? 99) - (TRACK_ORDER[b.data.track] ?? 99);
      if (tc !== 0) return tc;
      return a.data.stepOrder - b.data.stepOrder || a.slug.localeCompare(b.slug);
    });

  const sections: string[] = [
    '# BLOCKING (blocking.net) — Full AI × Blockchain Research & Curriculum Corpus',
    '',
    '> Complete machine-readable Markdown bundle of BLOCKING Deep Dive Reports, Learn Hub Guides, and Canonical Glossary Terms. For live Daily Roasts, Listed AI Briefs, and real-time CoinGecko/DeFiLlama protocol telemetry, connect an MCP client to `https://blocking.net/api/mcp`.',
    '',
    `- Summary Index: https://blocking.net/llms.txt`,
    `- MCP Endpoint (JSON-RPC 2.0): https://blocking.net/api/mcp`,
    `- Deep Dive Reports: ${reports.length}`,
    `- Learn Hub Guides: ${learn.length}`,
    `- Glossary Terms: ${GLOSSARY_TERMS.length}`,
    '',
    '================================================================================',
    `PART 1: DEEP DIVE REPORTS (${reports.length} MONOGRAPHS)`,
    '================================================================================',
  ];

  for (const r of reports) {
    sections.push(
      '',
      formatReportFullMarkdown(r.slug, r.data, r.body).trim(),
      '',
      '--------------------------------------------------------------------------------'
    );
  }

  sections.push(
    '',
    '================================================================================',
    `PART 2: LEARN HUB CURRICULUM (${learn.length} GUIDED LESSONS)`,
    '================================================================================'
  );

  for (const l of learn) {
    sections.push(
      '',
      formatLearnFullMarkdown(l.slug, l.data, l.body).trim(),
      '',
      '--------------------------------------------------------------------------------'
    );
  }

  sections.push(
    '',
    '================================================================================',
    `PART 3: CANONICAL AI × BLOCKCHAIN GLOSSARY (${GLOSSARY_TERMS.length} TERMS)`,
    '================================================================================',
    ''
  );

  for (const t of GLOSSARY_TERMS) {
    sections.push(
      `## ${t.term} (\`${t.id}\`)`,
      `- **Category:** ${t.category}`,
      `- **URL:** https://blocking.net/glossary/#${t.id}`,
      `- **Plain English:** ${t.plain_english}`,
      `- **Cynic's Translation:** ${t.cynics_translation}`,
      ''
    );
  }

  return new Response(sections.join('\n'), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-robots-tag': 'noindex',
      'cache-control': 'public, max-age=3600',
    },
  });
};
