/**
 * Pure cross-surface inbound reference scanner used by CRUD delete guards
 * and `--show` inspection across Reports, Learn, Roasts, Briefs, and Glossary.
 */

import fs from 'node:fs';
import { loadContentInventory } from './inventory-index.mjs';
import { listMdxFiles, parseFrontmatter } from './fs-utils.mjs';
import { LEARN_DIR, REPORTS_DIR } from './config.mjs';
import { stripFencedCodeBlocks } from './markdown-checks.mjs';

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildRouteRegex(kind, slug) {
  const esc = escapeRegExp(slug);
  if (kind === 'report') return new RegExp(`/reports/${esc}(?:/|(?=[#?)"'\\s\\])]|$))`, 'i');
  if (kind === 'learn') return new RegExp(`/learn/${esc}(?:/|(?=[#?)"'\\s\\])]|$))`, 'i');
  if (kind === 'roast') return new RegExp(`/(?:signals|roasts)/${esc}(?:/|(?=[#?)"'\\s\\])]|$))`, 'i');
  if (kind === 'brief') return new RegExp(`/briefs/${esc}(?:/|(?=[#?)"'\\s\\])]|$))`, 'i');
  return null;
}

export function findInboundReferences(kind, slugOrId, opts = {}) {
  const target = String(slugOrId || '').trim();
  const inv = loadContentInventory(opts);
  const articleRefs = [];
  const glossaryRelatedRefs = [];

  if (kind === 'glossary') {
    const term = inv.glossary.find((g) => g.id === target);
    if (term) {
      for (const cite of term.citedBy) {
        articleRefs.push(cite);
      }
    }
    for (const other of inv.glossary) {
      if (other.id === target) continue;
      if (other.related.includes(target)) {
        glossaryRelatedRefs.push({
          id: other.id,
          term: other.term,
          path: other.path,
        });
      }
    }
    return {
      articleRefs,
      glossaryRelatedRefs,
      total: articleRefs.length + glossaryRelatedRefs.length,
    };
  }

  const re = buildRouteRegex(kind, target);
  if (!re) {
    return { articleRefs, glossaryRelatedRefs, total: 0 };
  }

  const reportsDir = opts.reportsDir ?? REPORTS_DIR;
  const learnDir = opts.learnDir ?? LEARN_DIR;

  for (const file of listMdxFiles(reportsDir)) {
    if (kind === 'report' && file.slug === target) continue;
    const { data, body } = parseFrontmatter(file.raw, file.file);
    if (re.test(stripFencedCodeBlocks(body))) {
      articleRefs.push({
        type: 'report',
        slug: file.slug,
        title: String(data.title || file.slug),
        path: `/reports/${file.slug}/`,
      });
    }
  }

  for (const file of listMdxFiles(learnDir)) {
    if (kind === 'learn' && file.slug === target) continue;
    const { data, body } = parseFrontmatter(file.raw, file.file);
    if (re.test(stripFencedCodeBlocks(body))) {
      articleRefs.push({
        type: 'learn',
        slug: file.slug,
        title: String(data.title || file.slug),
        path: `/learn/${file.slug}/`,
      });
    }
  }

  if (inv.editorialPath && fs.existsSync(inv.editorialPath)) {
    const rawBundle = JSON.parse(fs.readFileSync(inv.editorialPath, 'utf8'));
    for (const r of rawBundle.roastSignals || []) {
      if (kind === 'roast' && r.slug === target) continue;
      const text = `${r.roastBody || ''}\n${r.caption || ''}\n${(r.sourceXUrls || []).join('\n')}`;
      if (re.test(text)) {
        articleRefs.push({
          type: 'roast',
          slug: r.slug,
          title: String(r.title || r.slug),
          path: `/signals/${r.slug}`,
        });
      }
    }
    for (const b of rawBundle.researchBriefs || []) {
      if (kind === 'brief' && b.slug === target) continue;
      if (re.test(stripFencedCodeBlocks(b.summaryMd || ''))) {
        articleRefs.push({
          type: 'brief',
          slug: b.slug,
          title: String(b.query || b.slug),
          path: `/briefs/${b.slug}`,
        });
      }
    }
  }

  return {
    articleRefs,
    glossaryRelatedRefs,
    total: articleRefs.length,
  };
}
