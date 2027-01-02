/**
 * Git-tag-based release diffing and single root `RELEASES.md` ledger helpers.
 * Zero date-batch bundles or carryforward snapshots required.
 */

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  BRIEFS_DIR,
  D1_ID,
  GLOSSARY_PATH,
  LEARN_DIR,
  REPORTS_DIR,
  ROASTS_DIR,
  ROOT,
  SITE_ORIGIN,
  WORKER_NAME,
} from './config.mjs';
import { listMdxFiles, loadAllBriefs, loadAllRoasts, parseFrontmatter } from './fs-utils.mjs';

const PLATFORM_PREFIX_RE = /^(?:src\/(?:server|pages|components|styles|layouts|lib)\/|src\/middleware\.ts$|scripts\/|\.github\/|\.githooks\/|cloudflare\.config\.ts$|astro\.config\.mjs$|package\.json$|pnpm-lock\.yaml$)/;

function runGit(args, cwd = ROOT) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

export function listReleaseTags(cwd = ROOT) {
  try {
    return runGit(['tag', '-l', 'release/*', '--sort=-creatordate'], cwd)
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function findLatestReleaseTag(cwd = ROOT) {
  const tags = listReleaseTags(cwd);
  return tags.length ? tags[0] : null;
}

export function computeNextReleaseTag(existingTags = [], now = new Date()) {
  const datePart = now.toISOString().slice(0, 10);
  const base = `release/${datePart}`;
  const tagSet = new Set(existingTags);
  if (!tagSet.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base}.${n}`;
    if (!tagSet.has(candidate)) return candidate;
  }
  return `${base}.${Date.now()}`;
}

function classifyChangedPaths(changedEntries) {
  const buckets = {
    reports: { added: [], updated: [], removed: [] },
    learn: { added: [], updated: [], removed: [] },
    roasts: { added: [], updated: [], removed: [] },
    briefs: { added: [], updated: [], removed: [] },
    glossaryChanged: false,
    platformFiles: [],
  };

  for (const { status, filePath } of changedEntries) {
    const code = String(status || '').charAt(0).toUpperCase();
    const bucket = code === 'A' ? 'added' : code === 'D' ? 'removed' : 'updated';

    const rMatch = filePath.match(/^src\/content\/reports\/([^/]+)\.mdx$/);
    if (rMatch) {
      buckets.reports[bucket].push(rMatch[1]);
      continue;
    }
    const lMatch = filePath.match(/^src\/content\/learn\/([^/]+)\.mdx$/);
    if (lMatch) {
      buckets.learn[bucket].push(lMatch[1]);
      continue;
    }
    const roMatch = filePath.match(/^src\/content\/roasts\/([^/]+)\.json$/);
    if (roMatch) {
      buckets.roasts[bucket].push(roMatch[1]);
      continue;
    }
    const bMatch = filePath.match(/^src\/content\/briefs\/([^/]+)\.json$/);
    if (bMatch) {
      buckets.briefs[bucket].push(bMatch[1]);
      continue;
    }
    if (filePath === 'src/content/glossary/terms.json') {
      buckets.glossaryChanged = true;
      continue;
    }
    if (PLATFORM_PREFIX_RE.test(filePath)) {
      buckets.platformFiles.push(filePath);
    }
  }
  return buckets;
}

function parseGitNameStatus(output) {
  const entries = [];
  for (const rawLine of String(output || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = line.split('\t');
    if (cols.length < 2) continue;
    const status = cols[0];
    const filePath = status.startsWith('R') && cols.length >= 3 ? cols[2] : cols[1];
    entries.push({ status, filePath });
  }
  return entries;
}

export function computeReleaseDiff({ sinceRef, opts = {} } = {}) {
  const cwd = opts.cwd ?? ROOT;
  const reportsDir = opts.reportsDir ?? REPORTS_DIR;
  const learnDir = opts.learnDir ?? LEARN_DIR;
  const roastsDir = opts.roastsDir ?? ROASTS_DIR;
  const briefsDir = opts.briefsDir ?? BRIEFS_DIR;
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;

  const baseRef = sinceRef !== undefined ? sinceRef : findLatestReleaseTag(cwd);
  const allReports = listMdxFiles(reportsDir).map((f) => {
    const { data } = parseFrontmatter(f.raw, f.file);
    return {
      slug: f.slug,
      title: String(data.title || f.slug),
      category: String(data.category || ''),
      readingTime: String(data.readingTime || ''),
      url: `${SITE_ORIGIN}/reports/${f.slug}/`,
    };
  });
  const allLearn = listMdxFiles(learnDir).map((f) => {
    const { data } = parseFrontmatter(f.raw, f.file);
    return {
      slug: f.slug,
      title: String(data.title || f.slug),
      track: String(data.track || ''),
      stepOrder: Number(data.stepOrder ?? 0),
      duration: String(data.duration || ''),
      url: `${SITE_ORIGIN}/learn/${f.slug}/`,
    };
  });
  const allRoasts = loadAllRoasts(roastsDir).map((r) => ({
    slug: r.slug,
    title: r.title,
    verdictStamp: r.verdictStamp,
    xHeatScore: r.xHeatScore,
    mediaR2Key: r.mediaR2Key,
    url: `${SITE_ORIGIN}/signals/${r.slug}`,
  }));
  const allBriefs = loadAllBriefs(briefsDir).map((b) => ({
    slug: b.slug,
    query: b.query,
    verdictBadge: b.verdictBadge,
    xSentimentScore: b.xSentimentScore,
    url: `${SITE_ORIGIN}/briefs/${b.slug}`,
  }));
  const allGlossary = glossaryPath && fs.existsSync(glossaryPath)
    ? JSON.parse(fs.readFileSync(glossaryPath, 'utf8'))
    : [];

  const reportsBySlug = new Map(allReports.map((r) => [r.slug, r]));
  const learnBySlug = new Map(allLearn.map((l) => [l.slug, l]));
  const roastsBySlug = new Map(allRoasts.map((r) => [r.slug, r]));
  const briefsBySlug = new Map(allBriefs.map((b) => [b.slug, b]));

  let changedEntries = [];
  if (Array.isArray(opts.changedPaths)) {
    changedEntries = opts.changedPaths;
  } else if (baseRef) {
    try {
      changedEntries = parseGitNameStatus(runGit(['diff', '--name-status', `${baseRef}..HEAD`], cwd));
    } catch {
      changedEntries = [];
    }
  }

  const classified = classifyChangedPaths(changedEntries);
  const mapSlugs = (slugs, bySlug, prefix) =>
    slugs.map((slug) => bySlug.get(slug) || { slug, title: slug, query: slug, url: `${SITE_ORIGIN}${prefix}${slug}` });

  const glossaryAdded = [];
  const glossaryRemoved = [];
  if (baseRef && classified.glossaryChanged && !opts.changedPaths) {
    try {
      const oldTerms = JSON.parse(runGit(['show', `${baseRef}:src/content/glossary/terms.json`], cwd));
      const oldIds = new Set(oldTerms.map((t) => t.id));
      const currIds = new Set(allGlossary.map((t) => t.id));
      for (const t of allGlossary) {
        if (!oldIds.has(t.id)) {
          glossaryAdded.push({ id: t.id, term: t.term, category: t.category, url: `${SITE_ORIGIN}/glossary/#${t.id}` });
        }
      }
      for (const t of oldTerms) {
        if (!currIds.has(t.id)) glossaryRemoved.push({ id: t.id, term: t.term });
      }
    } catch {
      // glossary not present in baseRef
    }
  }

  const hasContentChange =
    classified.reports.added.length +
      classified.reports.updated.length +
      classified.reports.removed.length +
      classified.learn.added.length +
      classified.learn.updated.length +
      classified.learn.removed.length +
      classified.roasts.added.length +
      classified.roasts.updated.length +
      classified.roasts.removed.length +
      classified.briefs.added.length +
      classified.briefs.updated.length +
      classified.briefs.removed.length +
      glossaryAdded.length +
      glossaryRemoved.length >
    0 || classified.glossaryChanged;
  const hasPlatformChange = classified.platformFiles.length > 0;
  const releaseKind = !baseRef
    ? 'baseline'
    : hasContentChange && hasPlatformChange
      ? 'content+platform'
      : hasContentChange
        ? 'content'
        : hasPlatformChange
          ? 'platform'
          : 'noop';

  return {
    baseRef: baseRef || null,
    releaseKind,
    generatedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    totals: {
      reports: allReports.length,
      learn: allLearn.length,
      roasts: allRoasts.length,
      briefs: allBriefs.length,
      glossary: allGlossary.length,
    },
    reports: {
      added: mapSlugs(classified.reports.added, reportsBySlug, '/reports/'),
      updated: mapSlugs(classified.reports.updated, reportsBySlug, '/reports/'),
      removed: classified.reports.removed.map((slug) => ({ slug })),
    },
    learn: {
      added: mapSlugs(classified.learn.added, learnBySlug, '/learn/'),
      updated: mapSlugs(classified.learn.updated, learnBySlug, '/learn/'),
      removed: classified.learn.removed.map((slug) => ({ slug })),
    },
    roasts: {
      added: mapSlugs(classified.roasts.added, roastsBySlug, '/signals/'),
      updated: mapSlugs(classified.roasts.updated, roastsBySlug, '/signals/'),
      removed: classified.roasts.removed.map((slug) => ({ slug })),
    },
    briefs: {
      added: mapSlugs(classified.briefs.added, briefsBySlug, '/briefs/'),
      updated: mapSlugs(classified.briefs.updated, briefsBySlug, '/briefs/'),
      removed: classified.briefs.removed.map((slug) => ({ slug })),
    },
    glossary: {
      added: glossaryAdded,
      removed: glossaryRemoved,
      updated: Boolean(classified.glossaryChanged && glossaryAdded.length === 0 && glossaryRemoved.length === 0),
    },
    platformFiles: classified.platformFiles,
  };
}

export function parseRollbackAnchorsFromLedger(markdown, targetTag = null) {
  const text = String(markdown || '');
  const sections = [...text.matchAll(/^##\s+Release\s+(\S+)\s*$/gm)];
  if (!sections.length) {
    return { releaseTag: null, workerVersionId: null, previousWorkerVersionId: null, d1Bookmark: null, capturedAtUtc: null };
  }

  let selectedIdx = 0;
  if (targetTag) {
    selectedIdx = sections.findIndex((m) => m[1] === targetTag);
    if (selectedIdx === -1) {
      return { releaseTag: null, workerVersionId: null, previousWorkerVersionId: null, d1Bookmark: null, capturedAtUtc: null };
    }
  }

  const start = sections[selectedIdx].index;
  const end = selectedIdx + 1 < sections.length ? sections[selectedIdx + 1].index : text.length;
  const block = text.slice(start, end);
  const pick = (re) => block.match(re)?.[1]?.trim() || null;

  return {
    releaseTag: sections[selectedIdx][1],
    workerVersionId: pick(/\*\*Worker Version ID:\*\*\s*`([^`]+)`/i),
    previousWorkerVersionId: pick(/\*\*Previous Worker Version ID:\*\*\s*`([^`]+)`/i),
    d1Bookmark: pick(/\*\*Pre-Deploy D1 Bookmark:\*\*\s*`([^`]+)`/i),
    capturedAtUtc: pick(/\*\*Anchor Captured UTC:\*\*\s*([^\s].*?)\s*$/im),
  };
}

export function renderReleaseEntryMarkdown(diff, meta = {}) {
  const tag = meta.releaseTag || computeNextReleaseTag();
  const lines = [
    `## Release ${tag}`,
    '',
    `- **Release Kind:** \`${diff.releaseKind}\``,
    `- **Baseline Ref:** \`${diff.baseRef || 'none'}\``,
    `- **Released UTC:** ${diff.generatedAtUtc}`,
    `- **Live Site:** ${SITE_ORIGIN}`,
  ];
  if (meta.workerVersionId) lines.push(`- **Worker Version ID:** \`${meta.workerVersionId}\``);
  if (meta.gitCommit) lines.push(`- **Git Commit:** \`${meta.gitCommit}\``);

  lines.push(
    '',
    '### Corpus Totals',
    '',
    '| Surface | Total |',
    '| --- | ---: |',
    `| Deep Dive Reports | ${diff.totals.reports} |`,
    `| Learn Hub Guides | ${diff.totals.learn} |`,
    `| Daily Roasts | ${diff.totals.roasts} |`,
    `| Research Briefs | ${diff.totals.briefs} |`,
    `| Glossary Terms | ${diff.totals.glossary} |`
  );

  const changes = [];
  for (const r of diff.reports.added) changes.push(`- **[NEW Report]** [${r.title}](${r.url})`);
  for (const r of diff.reports.updated) changes.push(`- **[Updated Report]** [${r.title}](${r.url})`);
  for (const l of diff.learn.added) changes.push(`- **[NEW Learn]** [${l.title}](${l.url})`);
  for (const l of diff.learn.updated) changes.push(`- **[Updated Learn]** [${l.title}](${l.url})`);
  for (const r of diff.roasts.added) changes.push(`- **[NEW Roast]** [${r.title}](${r.url}) — \`${r.verdictStamp || ''}\``);
  for (const r of diff.roasts.updated) changes.push(`- **[Updated Roast]** [${r.title}](${r.url})`);
  for (const b of diff.briefs.added) changes.push(`- **[NEW Brief]** [${b.query || b.slug}](${b.url}) — \`${b.verdictBadge || ''}\``);
  for (const b of diff.briefs.updated) changes.push(`- **[Updated Brief]** [${b.query || b.slug}](${b.url})`);
  for (const t of diff.glossary.added) changes.push(`- **[NEW Term]** [${t.term}](${t.url}) (\`${t.id}\`)`);
  if (diff.glossary?.updated) changes.push(`- **[Updated Glossary]** [Glossary](${SITE_ORIGIN}/glossary/)`);
  if (diff.platformFiles?.length) {
    changes.push(`- **Platform files changed (${diff.platformFiles.length}):** ${diff.platformFiles.slice(0, 8).map((p) => `\`${p}\``).join(', ')}${diff.platformFiles.length > 8 ? ', …' : ''}`);
  }
  if (changes.length) {
    lines.push('', '### Changes Since Baseline', '', ...changes);
  }

  if (meta.verification || meta.liveStorage || meta.liveHttp) {
    lines.push('', '### Verification & Live Receipts', '');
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
    if (meta.liveHttp) {
      lines.push(
        `- **Live HTTP (${meta.liveHttp.origin}):** ${meta.liveHttp.passed}/${meta.liveHttp.checked} probes passed`
      );
    }
  }

  const ra = meta.rollbackAnchor;
  if (ra && (ra.previousWorkerVersionId || ra.d1Bookmark)) {
    lines.push('', '### Rollback Anchors & Runbook', '');
    if (ra.previousWorkerVersionId) {
      lines.push(`- **Previous Worker Version ID:** \`${ra.previousWorkerVersionId}\``);
    }
    if (ra.d1Bookmark) {
      lines.push(`- **Pre-Deploy D1 Bookmark:** \`${ra.d1Bookmark}\``);
    }
    if (ra.capturedAtUtc) {
      lines.push(`- **Anchor Captured UTC:** ${ra.capturedAtUtc}`);
    }
    const rbCmds = [
      `pnpm run editorial:rollback -- --tag ${tag}`,
    ];
    if (ra.previousWorkerVersionId) {
      rbCmds.push(
        `pnpm exec cf workers deployments create --script-name ${WORKER_NAME} --strategy percentage --versions '[{"version_id":"${ra.previousWorkerVersionId}","percentage":100}]'`
      );
    }
    if (ra.d1Bookmark) {
      rbCmds.push(
        `pnpm exec cf d1 time-travel restore ${D1_ID} --bookmark ${ra.d1Bookmark} --dry-run`
      );
    }
    lines.push('', '```bash', ...rbCmds, '```');
  }

  return lines.join('\n') + '\n';
}

export function prependReleaseEntryToLedger(ledgerPath, entryMarkdown) {
  const header =
    '# BLOCKING Releases\n\nSingle chronological ledger of production releases on [blocking.net](https://blocking.net). Each entry records its immutable Git commit SHA, deployed Worker Version ID, rollback anchors, and diff summary computed directly from Git history.\n\n';
  const entry = entryMarkdown.trim() + '\n';

  if (!fs.existsSync(ledgerPath)) {
    fs.writeFileSync(ledgerPath, `${header}${entry}`, 'utf8');
    return;
  }

  const existing = fs.readFileSync(ledgerPath, 'utf8');
  const firstReleaseIdx = existing.search(/^##\s+Release\s+/m);
  if (firstReleaseIdx === -1) {
    fs.writeFileSync(ledgerPath, `${existing.trimEnd()}\n\n${entry}`, 'utf8');
    return;
  }
  const preamble = existing.slice(0, firstReleaseIdx).trimEnd();
  const rest = existing.slice(firstReleaseIdx).trimStart();
  fs.writeFileSync(ledgerPath, `${preamble}\n\n${entry}\n${rest}`, 'utf8');
}
