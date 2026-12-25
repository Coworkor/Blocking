/**
 * Pure release diffing & Release Notes Markdown generator comparing a target
 * editorial release against the immediately preceding release bundle.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  DATA_DIR,
  GLOSSARY_PATH,
  LEARN_DIR,
  RELEASES_DIR,
  REPORTS_DIR,
} from './config.mjs';
import { listMdxFiles, parseFrontmatter } from './fs-utils.mjs';

const SITE_ORIGIN = 'https://blocking.net';

function listReleaseDates(dataDir) {
  if (!dataDir || !fs.existsSync(dataDir)) return [];
  return fs
    .readdirSync(dataDir)
    .map((f) => f.match(/^editorial-(\d{4}-\d{2}-\d{2})\.json$/)?.[1])
    .filter(Boolean)
    .sort();
}

export function resolveReleasePair({ dataDir = DATA_DIR, date, prevDate } = {}) {
  const dates = listReleaseDates(dataDir);
  if (!dates.length) {
    throw new Error(`No editorial-YYYY-MM-DD.json bundles found in ${dataDir}`);
  }
  const targetDate = typeof date === 'string' && date.trim() ? date.trim() : dates[dates.length - 1];
  const targetPath = path.join(dataDir, `editorial-${targetDate}.json`);
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Target release bundle not found: ${targetPath}`);
  }

  let resolvedPrevDate = null;
  if (typeof prevDate === 'string' && prevDate.trim()) {
    resolvedPrevDate = prevDate.trim();
  } else {
    const earlier = dates.filter((d) => d < targetDate);
    resolvedPrevDate = earlier.length ? earlier[earlier.length - 1] : null;
  }
  const prevPath = resolvedPrevDate ? path.join(dataDir, `editorial-${resolvedPrevDate}.json`) : null;
  return {
    targetDate,
    targetPath,
    prevDate: prevPath && fs.existsSync(prevPath) ? resolvedPrevDate : null,
    prevPath: prevPath && fs.existsSync(prevPath) ? prevPath : null,
  };
}

function stableJson(val) {
  return JSON.stringify(val ?? null);
}

function diffCollectionBySlug(currentItems, prevItems, signatureFn) {
  if (!prevItems) {
    return { added: [...currentItems], updated: [], removed: [] };
  }
  const prevMap = new Map(prevItems.map((item) => [item.slug, item]));
  const currMap = new Map(currentItems.map((item) => [item.slug, item]));
  const added = [];
  const updated = [];
  const removed = [];

  for (const item of currentItems) {
    const prev = prevMap.get(item.slug);
    if (!prev) {
      added.push(item);
    } else if (signatureFn(item) !== signatureFn(prev)) {
      updated.push(item);
    }
  }
  for (const prev of prevItems) {
    if (!currMap.has(prev.slug)) removed.push(prev);
  }
  return { added, updated, removed };
}

function isInReleaseWindow(itemDate, targetDate, prevDate) {
  if (!itemDate) return false;
  if (prevDate) return itemDate > prevDate && itemDate <= targetDate;
  return itemDate === targetDate;
}

function loadNewGlossaryTerms({ releasesDir, releaseDate, glossaryPath }) {
  const glossaryRaw = glossaryPath && fs.existsSync(glossaryPath)
    ? JSON.parse(fs.readFileSync(glossaryPath, 'utf8'))
    : [];
  const glossaryById = new Map(glossaryRaw.map((t) => [t.id, t]));
  const addedMap = new Map();

  const releaseDir = releasesDir && releaseDate ? path.join(releasesDir, releaseDate) : null;
  if (releaseDir && fs.existsSync(releaseDir)) {
    const shards = fs
      .readdirSync(releaseDir)
      .filter((f) => /^direction-.+\.json$/.test(f))
      .sort();
    for (const sf of shards) {
      const parsed = JSON.parse(fs.readFileSync(path.join(releaseDir, sf), 'utf8'));
      for (const term of parsed.glossaryAdditions || []) {
        if (term?.id && !addedMap.has(term.id)) {
          addedMap.set(term.id, term);
        }
      }
    }
    if (addedMap.size === 0) {
      const ledgerPath = path.join(releaseDir, 'fact-ledger.json');
      if (fs.existsSync(ledgerPath)) {
        const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
        for (const id of ledger.approvedGlossaryIds || []) {
          const found = glossaryById.get(id);
          if (found && !addedMap.has(id)) addedMap.set(id, found);
        }
      }
    }
  }

  return {
    total: glossaryRaw.length,
    added: [...addedMap.values()],
  };
}

export function computeReleaseDiff({ date, prevDate, opts = {} } = {}) {
  const reportsDir = opts.reportsDir ?? REPORTS_DIR;
  const learnDir = opts.learnDir ?? LEARN_DIR;
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;
  const dataDir = opts.dataDir ?? DATA_DIR;
  const releasesDir = opts.releasesDir ?? RELEASES_DIR;

  const pair = resolveReleasePair({ dataDir, date, prevDate });
  const targetBundle = JSON.parse(fs.readFileSync(pair.targetPath, 'utf8'));
  const prevBundle = pair.prevPath ? JSON.parse(fs.readFileSync(pair.prevPath, 'utf8')) : null;

  const roastDiff = diffCollectionBySlug(
    targetBundle.roastSignals || [],
    prevBundle ? prevBundle.roastSignals || [] : null,
    (r) =>
      stableJson({
        title: r.title,
        caption: r.caption,
        roastBody: r.roastBody,
        verdictStamp: r.verdictStamp,
        xHeatScore: r.xHeatScore,
        sourceXUrls: r.sourceXUrls || [],
        mediaR2Key: r.mediaR2Key,
      })
  );

  const briefDiff = diffCollectionBySlug(
    targetBundle.researchBriefs || [],
    prevBundle ? prevBundle.researchBriefs || [] : null,
    (b) =>
      stableJson({
        query: b.query,
        verdictBadge: b.verdictBadge,
        xSentimentScore: b.xSentimentScore,
        summaryMd: b.summaryMd,
        keyRisks: b.keyRisks,
        telemetry: b.telemetry,
      })
  );

  const allReports = listMdxFiles(reportsDir).map((f) => {
    const { data } = parseFrontmatter(f.raw, f.file);
    return {
      slug: f.slug,
      title: String(data.title || f.slug),
      category: String(data.category || ''),
      readingTime: String(data.readingTime || ''),
      publishedAt: data.publishedAt ? String(data.publishedAt) : null,
      url: `${SITE_ORIGIN}/reports/${f.slug}/`,
    };
  });
  const newReports = allReports
    .filter((r) => isInReleaseWindow(r.publishedAt, pair.targetDate, pair.prevDate))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  const allLearn = listMdxFiles(learnDir).map((f) => {
    const { data } = parseFrontmatter(f.raw, f.file);
    return {
      slug: f.slug,
      title: String(data.title || f.slug),
      track: String(data.track || ''),
      stepOrder: Number(data.stepOrder ?? 0),
      duration: String(data.duration || ''),
      publishedAt: data.publishedAt ? String(data.publishedAt) : null,
      url: `${SITE_ORIGIN}/learn/${f.slug}/`,
    };
  });
  const newLearn = allLearn
    .filter((l) => isInReleaseWindow(l.publishedAt, pair.targetDate, pair.prevDate))
    .sort((a, b) => a.track.localeCompare(b.track) || a.stepOrder - b.stepOrder);

  const glossaryInfo = loadNewGlossaryTerms({
    releasesDir,
    releaseDate: pair.targetDate,
    glossaryPath,
  });

  const stripRoast = (r) => ({
    slug: r.slug,
    title: r.title,
    verdictStamp: r.verdictStamp,
    xHeatScore: r.xHeatScore,
    caption: r.caption || '',
    url: `${SITE_ORIGIN}/signals/${r.slug}`,
  });
  const stripBrief = (b) => ({
    slug: b.slug,
    query: b.query,
    topicTag: b.topicTag,
    verdictBadge: b.verdictBadge,
    xSentimentScore: b.xSentimentScore,
    url: `${SITE_ORIGIN}/briefs/${b.slug}`,
  });
  const stripTerm = (t) => ({
    id: t.id,
    term: t.term,
    category: t.category,
    url: `${SITE_ORIGIN}/glossary/#${t.id}`,
  });

  return {
    releaseDate: pair.targetDate,
    prevReleaseDate: pair.prevDate,
    generatedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    totals: {
      reports: allReports.length,
      learn: allLearn.length,
      roasts: (targetBundle.roastSignals || []).length,
      briefs: (targetBundle.researchBriefs || []).length,
      glossary: glossaryInfo.total,
    },
    reports: { added: newReports },
    learn: { added: newLearn },
    roasts: {
      added: roastDiff.added.map(stripRoast),
      updated: roastDiff.updated.map(stripRoast),
      removed: roastDiff.removed.map(stripRoast),
    },
    briefs: {
      added: briefDiff.added.map(stripBrief),
      updated: briefDiff.updated.map(stripBrief),
      removed: briefDiff.removed.map(stripBrief),
    },
    glossary: { added: glossaryInfo.added.map(stripTerm) },
  };
}

function formatDelta(added, removed = 0) {
  if (!added && !removed) return '—';
  const parts = [];
  if (added) parts.push(`+${added}`);
  if (removed) parts.push(`-${removed}`);
  return parts.join(' / ');
}

export function renderReleaseNotesMarkdown(diff, meta = {}) {
  const lines = [
    `# BLOCKING Release ${diff.releaseDate}`,
    '',
    `- **Baseline:** ${diff.prevReleaseDate || 'Initial release'}`,
    `- **Generated UTC:** ${diff.generatedAtUtc}`,
    `- **Live Site:** ${SITE_ORIGIN}`,
  ];
  if (meta.workerVersionId) lines.push(`- **Worker Version ID:** \`${meta.workerVersionId}\``);
  if (meta.gitCommit) lines.push(`- **Git Commit:** \`${meta.gitCommit}\``);

  lines.push(
    '',
    '## Corpus Totals',
    '',
    '| Surface | Total | Delta |',
    '| --- | ---: | ---: |',
    `| Deep Dive Reports | ${diff.totals.reports} | ${formatDelta(diff.reports.added.length)} |`,
    `| Learn Hub Guides | ${diff.totals.learn} | ${formatDelta(diff.learn.added.length)} |`,
    `| Daily Roasts | ${diff.totals.roasts} | ${formatDelta(diff.roasts.added.length, diff.roasts.removed.length)} |`,
    `| Research Briefs | ${diff.totals.briefs} | ${formatDelta(diff.briefs.added.length, diff.briefs.removed.length)} |`,
    `| Glossary Terms | ${diff.totals.glossary} | ${formatDelta(diff.glossary.added.length)} |`
  );

  if (diff.reports.added.length) {
    lines.push('', '## New Deep Dive Reports', '');
    for (const r of diff.reports.added) {
      lines.push(`- [${r.title}](${r.url}) — *${r.category}* (${r.readingTime})`);
    }
  }

  if (diff.learn.added.length) {
    lines.push('', '## New Learn Hub Guides', '');
    for (const l of diff.learn.added) {
      lines.push(`- [${l.title}](${l.url}) — \`${l.track}\` Step ${l.stepOrder} (${l.duration})`);
    }
  }

  if (diff.roasts.added.length || diff.roasts.updated.length || diff.roasts.removed.length) {
    lines.push('', '## Daily Roasts', '');
    for (const r of diff.roasts.added) {
      lines.push(`- **[NEW]** [${r.title}](${r.url}) — \`${r.verdictStamp}\` (heat ${r.xHeatScore})`);
    }
    if (diff.roasts.updated.length) {
      lines.push(`- **Updated:** ${diff.roasts.updated.length} existing roast(s) (${diff.roasts.updated.map((r) => `\`${r.slug}\``).slice(0, 6).join(', ')}${diff.roasts.updated.length > 6 ? ', …' : ''})`);
    }
    for (const r of diff.roasts.removed) {
      lines.push(`- **[REMOVED]** \`${r.slug}\` — ${r.title}`);
    }
  }

  if (diff.briefs.added.length || diff.briefs.updated.length || diff.briefs.removed.length) {
    lines.push('', '## Research Briefs', '');
    for (const b of diff.briefs.added) {
      lines.push(`- **[NEW]** [${b.query}](${b.url}) — \`${b.verdictBadge}\` (sentiment ${b.xSentimentScore}/100)`);
    }
    if (diff.briefs.updated.length) {
      lines.push(`- **Updated:** ${diff.briefs.updated.length} existing brief(s)`);
    }
    for (const b of diff.briefs.removed) {
      lines.push(`- **[REMOVED]** \`${b.slug}\` — ${b.query}`);
    }
  }

  if (diff.glossary.added.length) {
    lines.push('', '## Glossary Additions', '');
    for (const t of diff.glossary.added) {
      lines.push(`- [${t.term}](${t.url}) (\`${t.id}\`, *${t.category}*)`);
    }
  }

  if (meta.verification || meta.liveStorage) {
    lines.push('', '## Verification & Live Deployment Receipts', '');
    if (meta.verification) lines.push(`- **Verification:** ${meta.verification}`);
    if (meta.liveStorage) {
      const ls = meta.liveStorage;
      lines.push(
        `- **D1 (${ls.target}):** ${ls.d1.roasts} roasts (${ls.d1.roastsWithCaption} captions, ${ls.d1.roastsWithSources} sourced), ${ls.d1.maxBlockBriefs} max-block briefs`
      );
      if (ls.r2) {
        lines.push(
          `- **R2 (${ls.target}):** ${ls.r2.total} cartoon objects (${ls.r2.missingKeys.length} missing, ${ls.r2.orphanKeys.length} orphans)`
        );
      }
    }
  }

  const dispatchLines = [`BLOCKING ${diff.releaseDate} Release is live on blocking.net:`];
  for (const r of diff.reports.added) dispatchLines.push(`• Report: ${r.title} ${r.url}`);
  for (const l of diff.learn.added) dispatchLines.push(`• Guide (${l.track} #${l.stepOrder}): ${l.title} ${l.url}`);
  for (const r of diff.roasts.added) dispatchLines.push(`• Roast [${r.verdictStamp}]: ${r.url}`);
  if (diff.glossary.added.length) {
    dispatchLines.push(`• +${diff.glossary.added.length} Glossary terms: ${diff.glossary.added.map((t) => t.id).join(', ')}`);
  }

  lines.push(
    '',
    '## Ready-to-Post Social Dispatch (X / Telegram)',
    '',
    '```text',
    ...dispatchLines,
    '```',
    ''
  );
  return lines.join('\n');
}
