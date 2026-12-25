/**
 * CLI command: `editorial:inventory`
 * Fast read-only inspection of all existing BLOCKING content across Reports,
 * Learn Guides, Daily Roasts, Research Briefs, and Glossary Terms.
 */

import {
  checkTopicOverlapAndLinks,
  computeCoverageSummary,
  inspectEntry,
  listEntries,
  loadContentInventory,
  searchInventory,
} from '../lib/inventory-index.mjs';

function printHelp() {
  console.log(`Usage: pnpm run editorial:inventory -- [options]

Modes (read-only):
  (no flags)                          Site coverage, track gaps, verdict balance & orphan glossary terms
  --show <slug-or-id>                 Inspect one item (headings, takeaways/risks, backlinks, links)
  --check "<candidate topic pitch>"   Dedupe overlap check + ready-to-paste internal link kit
  --query "<keywords>"                Ranked full-text search across all 5 surfaces
  --links                             Copy-paste internal link cheatsheet (combinable with filters)
  --type <all|report|learn|roast|brief|glossary>

Filters & Output:
  --category <substr>                 Filter by category / topicTag / kicker
  --track <beginner|builder|skeptic>  Filter Learn guides by track
  --since <YYYY-MM-DD>                Filter items published on/after date
  --orphan                            Only glossary terms with 0 citations
  --sort <date|title|slug|score|step> Sort listed entries
  --order <asc|desc>                  Sort direction
  --offset <n>                        Skip first n rows
  --limit <n>                         Max rows returned
  --date <YYYY-MM-DD>                 Inspect a specific editorial-YYYY-MM-DD.json release
  --json                              Emit machine-readable JSON for any mode
  --help, -h                          Show this help text

Examples:
  pnpm run editorial:inventory
  pnpm run editorial:inventory -- --check "Scroll DAO private AI zkEVM pivot"
  pnpm run editorial:inventory -- --query "x402 NEAR" --json
  pnpm run editorial:inventory -- --show specification-gap
  pnpm run editorial:inventory -- --links --type learn --track skeptic`);
}

function formatMapCounts(obj) {
  const entries = Object.entries(obj || {});
  if (!entries.length) return 'none';
  return entries
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k, v]) => `${k}: ${v}`)
    .join(' | ');
}

function printSummary(summary) {
  const { counts, learnTracks, reportCategories, verdictDistribution, glossaryCoverage, recentVisualStyles } = summary;
  console.log(`=== BLOCKING Content Inventory (Release: ${summary.releaseDate || 'none'}) ===`);
  console.log(
    `Totals: ${counts.reports} Reports | ${counts.learn} Learn Guides | ${counts.roasts} Roasts | ${counts.briefs} Briefs | ${counts.glossary} Glossary Terms (${counts.total} total)`
  );

  console.log('\n--- Learn Tracks & Next Step Order ---');
  for (const track of ['beginner', 'builder', 'skeptic']) {
    const info = learnTracks[track];
    console.log(
      `  ${track.toUpperCase()} (${info.count} guides, latest: ${info.latestDate || '—'}) -> Next: Step ${info.nextStepOrder}`
    );
    for (const s of info.steps) {
      console.log(`    Step ${s.stepOrder}: ${s.title} (${s.path})`);
    }
  }

  console.log('\n--- Report Categories & Recency ---');
  for (const c of reportCategories) {
    console.log(`  - ${c.category}: ${c.count} (latest: ${c.latestDate || '—'}) [${c.slugs.join(', ')}]`);
  }

  console.log('\n--- Verdict / Stance Balance ---');
  console.log(`  Latest Roast Stamps (${summary.releaseDate || '—'}): ${formatMapCounts(verdictDistribution.recentRoastStamps)}`);
  console.log(`  All Roast Stamps: ${formatMapCounts(verdictDistribution.roastStamps)}`);
  console.log(`  Latest Brief Verdicts (${summary.releaseDate || '—'}): ${formatMapCounts(verdictDistribution.recentBriefVerdicts)}`);
  console.log(`  All Brief Verdicts: ${formatMapCounts(verdictDistribution.briefVerdicts)}`);

  if (recentVisualStyles.length > 0) {
    console.log('\n--- Recent Cartoon Visual Styles (avoid repeating back-to-back) ---');
    for (const vs of recentVisualStyles) {
      console.log(`  - ${vs.slug}: ${vs.style}`);
    }
  }

  console.log(`\n--- Glossary Coverage (${glossaryCoverage.total} terms) ---`);
  console.log(`  Categories: ${formatMapCounts(glossaryCoverage.byCategory)}`);
  const orphans = glossaryCoverage.orphanTerms;
  console.log(`  Orphan terms (0 citations across Reports/Learn/Briefs): ${orphans.length}`);
  for (const o of orphans.slice(0, 12)) {
    console.log(`    - ${o.id} (${o.category}): ${o.path}`);
  }
  if (orphans.length > 12) {
    console.log(`    ... and ${orphans.length - 12} more (pass --json for full list)`);
  }

  console.log('\nTip: Use --check "<pitch>", --query "<keywords>", --show <slug|id>, --links, or --json.');
}

function printShow(item) {
  console.log(`=== [${item.type.toUpperCase()}] ${item.title} ===`);
  console.log(`ID / Slug: ${item.id} / ${item.slug}`);
  if (item.date) console.log(`Date:      ${item.publishedAt || item.createdAt || item.date}`);
  if (item.category) console.log(`Category:  ${item.category}`);
  if (item.track) console.log(`Track:     ${item.track} · Step ${item.stepOrder}`);
  if (item.topicTag) console.log(`Topic Tag: ${item.topicTag}`);
  if (item.kicker) console.log(`Kicker:    ${item.kicker}`);
  if (item.verdictStamp || item.verdictBadge) console.log(`Verdict:   ${item.verdictStamp || item.verdictBadge}`);
  console.log(`Path:      ${item.path}`);
  console.log(`URL:       ${item.url}`);

  console.log('\nReady-to-Paste Links:');
  console.log(`  Markdown:   ${item.markdownLink}`);
  if (item.type === 'glossary') {
    console.log(`  Manuscript: ${item.manuscriptTag}`);
    console.log(`  MDX:        ${item.mdxTag}`);
    console.log(`  Brief MD:   ${item.briefLink}`);
  }

  if (item.subtitle) console.log(`\nSubtitle: ${item.subtitle}`);
  if (item.summary) console.log(`\nSummary: ${item.summary}`);
  if (item.caption) console.log(`\nCaption: ${item.caption}`);
  if (item.plain_english) console.log(`\nPlain English: ${item.plain_english}`);
  if (item.cynics_translation) console.log(`Cynic's Translation: ${item.cynics_translation}`);

  if (item.headings?.length) {
    console.log(`\nHeadings (${item.headings.length}):`);
    for (const h of item.headings) console.log(`  - ${h}`);
  }
  if (item.keyTakeaways?.length) {
    console.log('\nKey Takeaways:');
    for (const k of item.keyTakeaways) console.log(`  - ${k}`);
  }
  if (item.keyRisks?.length) {
    console.log('\nKey Risks:');
    for (const k of item.keyRisks) console.log(`  - ${k}`);
  }
  if (item.termIds?.length) {
    console.log(`\nCited Glossary Terms (${item.termIds.length}): ${item.termIds.join(', ')}`);
  }
  if (item.related?.length) {
    console.log(`\nRelated Glossary IDs: ${item.related.join(', ')}`);
  }
  if (item.citedBy?.length) {
    console.log(`\nCited By (${item.citedBy.length}):`);
    for (const c of item.citedBy) console.log(`  - [${c.type}] ${c.title} (${c.path})`);
  } else if (item.type === 'glossary') {
    console.log('\nCited By: 0 (orphan term — good candidate to link in upcoming pieces)');
  }
  if (item.relatedEntries?.length) {
    console.log(`\nRelated Articles (${item.relatedEntries.length}):`);
    for (const r of item.relatedEntries) {
      const reason = r.sharedTerms > 0 ? `${r.sharedTerms} shared terms` : 'same category/track';
      console.log(`  - [${r.type}] ${r.markdownLink} (${reason})`);
    }
  }
}

function printCheck(result) {
  console.log(`=== Topic Overlap & Internal-Link Kit ===`);
  console.log(`Pitch:   ${result.pitch}`);
  console.log(`Tokens:  ${result.specificTokens.join(', ') || '(none)'}`);
  console.log(`Status:  ${result.riskLevel}`);
  console.log(`Action:  ${result.recommendation}`);

  if (result.highOverlap.length) {
    console.log(`\n[HIGH_OVERLAP] (${result.highOverlap.length}):`);
    for (const h of result.highOverlap) {
      console.log(`  - [${h.type}] ${h.date || '—'} | score=${h.score} cov=${Math.round(h.coverage * 100)}% | ${h.title} (${h.path})`);
    }
  }
  if (result.seriesCandidates.length) {
    console.log(`\n[SERIES_CANDIDATE] (${result.seriesCandidates.length}):`);
    for (const h of result.seriesCandidates) {
      console.log(`  - [${h.type}] ${h.date || '—'} | score=${h.score} cov=${Math.round(h.coverage * 100)}% | ${h.title} (${h.path})`);
    }
  }
  if (result.backgroundAnchors.length) {
    console.log(`\n[BACKGROUND_ANCHOR] (${result.backgroundAnchors.length}):`);
    for (const h of result.backgroundAnchors) {
      console.log(`  - [${h.type}] ${h.date || '—'} | score=${h.score} | ${h.title} (${h.path})`);
    }
  }

  console.log('\n--- Ready-to-Paste Internal Link Kit ---');
  if (result.internalLinks.articles.length) {
    console.log('Articles (Markdown):');
    for (const a of result.internalLinks.articles) {
      console.log(`  - ${a.markdownLink}`);
    }
  } else {
    console.log('Articles: (no matching articles)');
  }
  if (result.internalLinks.glossary.length) {
    console.log('Glossary Terms:');
    for (const g of result.internalLinks.glossary) {
      console.log(`  - ${g.manuscriptTag}  |  ${g.mdxTag}  |  ${g.briefLink}`);
    }
  }

  console.log('\n--- Continuity Hints ---');
  const next = result.continuityHints.nextLearnSteps;
  console.log(`  Next Learn Steps: beginner=Step ${next.beginner} | builder=Step ${next.builder} | skeptic=Step ${next.skeptic}`);
  if (result.continuityHints.matchingReportCategories.length) {
    const cats = result.continuityHints.matchingReportCategories
      .map((c) => `${c.category} (${c.count}, latest ${c.latestDate || '—'})`)
      .join(' | ');
    console.log(`  Matching Report Categories: ${cats}`);
  }
  console.log(`  Recent Roast Stamps (${result.continuityHints.latestReleaseDate || '—'}): ${formatMapCounts(result.continuityHints.recentVerdictBalance.roastStamps)}`);
  console.log(`  Recent Brief Verdicts (${result.continuityHints.latestReleaseDate || '—'}): ${formatMapCounts(result.continuityHints.recentVerdictBalance.briefVerdicts)}`);
}

function printSearch(hits, query) {
  console.log(`=== Search Results for "${query}" (${hits.length}) ===`);
  if (!hits.length) {
    console.log('  (no matches)');
    return;
  }
  for (const h of hits) {
    console.log(
      `  [${h.type}] score=${h.score} | ${h.date || '—'} | ${h.slug} | ${h.title} | ${h.path} (matched: ${h.matchedFields.join(',')})`
    );
  }
}

function printLinks(records) {
  console.log(`=== Internal Link Cheatsheet (${records.length}) ===`);
  for (const r of records) {
    if (r.type === 'glossary') {
      console.log(`  [glossary] ${r.manuscriptTag} | ${r.mdxTag} | ${r.briefLink}`);
    } else {
      console.log(`  [${r.type}] ${r.markdownLink}`);
    }
  }
}

function printList(records) {
  console.log(`=== Inventory Entries (${records.length}) ===`);
  for (const r of records) {
    console.log(`  [${r.type}] ${r.date || '—'} | ${r.slug} | ${r.category} | ${r.title} | ${r.path}`);
  }
}

function emit(payload, asJson, printer) {
  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    printer(payload);
  }
}

export function cmdInventory(positionals = [], flags = {}) {
  if (flags.help || flags.h) {
    printHelp();
    return;
  }

  const asJson = Boolean(flags.json);
  const inv = loadContentInventory({
    date: typeof flags.date === 'string' ? flags.date : undefined,
  });

  const filterOpts = {
    type: typeof flags.type === 'string' ? flags.type : undefined,
    category: typeof flags.category === 'string' ? flags.category : undefined,
    track: typeof flags.track === 'string' ? flags.track : undefined,
    since: typeof flags.since === 'string' ? flags.since : undefined,
    orphan: Boolean(flags.orphan),
    sort: typeof flags.sort === 'string' ? flags.sort : undefined,
    order: typeof flags.order === 'string' ? flags.order : undefined,
    offset: flags.offset !== undefined ? Number(flags.offset) : undefined,
    limit: flags.limit ? Number(flags.limit) : undefined,
  };

  if (typeof flags.show === 'string') {
    const item = inspectEntry(inv, flags.show);
    if (!item) {
      throw new Error(`Entry not found for slug or ID: ${flags.show}`);
    }
    emit(item, asJson, printShow);
    return;
  }

  if (typeof flags.check === 'string') {
    const result = checkTopicOverlapAndLinks(inv, flags.check, filterOpts);
    emit(result, asJson, printCheck);
    return;
  }

  const query =
    typeof flags.query === 'string'
      ? flags.query
      : positionals.length
        ? positionals.join(' ')
        : null;

  if (flags.links) {
    const records = query ? searchInventory(inv, query, filterOpts) : listEntries(inv, filterOpts);
    emit(records, asJson, printLinks);
    return;
  }

  if (query) {
    const hits = searchInventory(inv, query, filterOpts);
    emit(hits, asJson, (h) => printSearch(h, query));
    return;
  }

  if (filterOpts.type || filterOpts.category || filterOpts.track || filterOpts.since || filterOpts.orphan || filterOpts.sort || filterOpts.offset || filterOpts.limit) {
    const records = listEntries(inv, filterOpts);
    emit(records, asJson, printList);
    return;
  }

  const summary = computeCoverageSummary(inv);
  emit(summary, asJson, printSummary);
}
