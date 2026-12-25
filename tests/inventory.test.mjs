import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  checkTopicOverlapAndLinks,
  computeCoverageSummary,
  inspectEntry,
  listEntries,
  loadContentInventory,
  searchInventory,
  tokenize,
} from '../scripts/editorial/lib/inventory-index.mjs';

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blocking-inv-'));
  const reportsDir = path.join(root, 'reports');
  const learnDir = path.join(root, 'learn');
  const dataDir = path.join(root, 'data');
  const releasesDir = path.join(root, 'releases');
  const glossaryPath = path.join(root, 'terms.json');

  fs.mkdirSync(reportsDir, { recursive: true });
  fs.mkdirSync(learnDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(releasesDir, '2026-12-25'), { recursive: true });

  fs.writeFileSync(
    path.join(reportsDir, 'post-quantum-audit.mdx'),
    `---
title: "Post-Quantum ML-DSA-65 Audit"
subtitle: "Comparing lattice signatures against ECC"
category: "Post-Quantum Security"
readingTime: "10 min read"
publishedAt: "2026-12-25"
keyTakeaways: ["ML-DSA-65 adds 51.7x signature overhead."]
metrics: [{"label":"ECC Breaks","value":"0","delta":"Baseline"}]
---

import Term from "../../components/editorial/Term.astro";

## Real Heading One

Checking <Term id="spec-gap">specification gaps</Term> and <Term id="pq-switch">kill switches</Term>.

\`\`\`python
# Fake heading inside code block
def check():
    return "<Term id=\\"fake-term\\">ignore</Term>"
\`\`\`

### Real Heading Two
`
  );

  fs.writeFileSync(
    path.join(learnDir, 'depin-host-audit.mdx'),
    `---
title: "Auditing DePIN Host Security"
track: "skeptic"
stepOrder: 2
summary: "Hands-on daemon and pause-switch check"
duration: "8 min"
---

import Term from "../../components/editorial/Term.astro";

## Gate 1 Isolation

Review <Term id="spec-gap">spec gaps</Term> in host containers.

\`\`\`sh
# Shell comment must not become a heading
echo "ok"
\`\`\`
`
  );

  fs.writeFileSync(
    path.join(learnDir, 'intro-wallets.mdx'),
    `---
title: "Wallets Explained"
track: "beginner"
stepOrder: 1
summary: "Plain-English keys"
duration: "5 min"
publishedAt: "2026-12-20"
---

## Keys 101
`
  );

  fs.writeFileSync(
    path.join(dataDir, 'editorial-2026-12-25.json'),
    JSON.stringify({
      releaseDate: '2026-12-25',
      roastSignals: [
        {
          id: 'r1',
          slug: 'evernode-no-pause-roast',
          title: 'Evernode DePIN Ships Without Pause Button',
          kicker: 'DAILY ROAST · DEPIN SECURITY',
          verdictStamp: 'INFRASTRUCTURE COPE',
          xHeatScore: 95,
          caption: 'Sashimono drain forced a snapshot relaunch.',
          roastBody: 'Plain text roast about Sashimono and EVR.',
          mediaR2Key: 'cartoons/evernode-no-pause-roast.jpg',
          publishedAt: '2026-12-25T14:30:00Z',
        },
        {
          id: 'r2',
          slug: 'x402-ships-live',
          title: 'x402 Ships Cross-Chain USDC',
          kicker: 'DAILY ROAST · RAILS',
          verdictStamp: 'SHIPPING CODE',
          xHeatScore: 90,
          caption: 'Real settlement beats vapor.',
          roastBody: 'Agents pay USDC across chains.',
          mediaR2Key: 'cartoons/x402-ships-live.jpg',
          publishedAt: '2026-12-25T14:20:00Z',
        },
      ],
      researchBriefs: [
        {
          id: 'b1',
          slug: 'evernode-brief',
          query: 'Evernode Sashimono Exploit Analysis',
          topicTag: 'DEPIN SECURITY',
          verdictBadge: 'STRUCTURAL RISK',
          xSentimentScore: 28,
          createdAt: '2026-12-25T14:30:00Z',
          keyRisks: ['Uncapped hooks drain reserves.'],
          telemetry: { sources: ['evernode.org'] },
          summaryMd: '## Verdict\n\nSee [spec gap](/glossary/#spec-gap) for details.',
        },
      ],
    })
  );

  fs.writeFileSync(
    glossaryPath,
    JSON.stringify([
      {
        id: 'spec-gap',
        term: 'Specification Gap',
        category: 'Zero-Knowledge',
        plain_english: 'Delta between formal syntax and real adversaries.',
        cynics_translation: 'Green checkmark on the wrong equation.',
        related: ['pq-switch'],
      },
      {
        id: 'pq-switch',
        term: 'Post-Quantum Kill Switch',
        category: 'Post-Quantum Security',
        plain_english: 'Emergency curve deprecation rule.',
        cynics_translation: 'Pull the plug before quantum arrives.',
        related: ['spec-gap'],
      },
      {
        id: 'orphan-term',
        term: 'Orphan Concept',
        category: 'Market Structure',
        plain_english: 'Term not yet cited anywhere.',
        cynics_translation: 'Sitting lonely in the glossary.',
        related: [],
      },
    ])
  );

  fs.writeFileSync(
    path.join(releasesDir, '2026-12-25', 'fact-ledger.json'),
    JSON.stringify({
      releaseDate: '2026-12-25',
      visualStyleSlots: {
        'evernode-no-pause-roast': '3D claymation fire drill',
      },
    })
  );

  return {
    root,
    opts: { reportsDir, learnDir, glossaryPath, dataDir, releasesDir },
  };
}

describe('inventory-index (isolated fixture)', () => {
  it('loads all 5 surfaces with exact canonical paths and ignores code-fence comments/terms', () => {
    const fx = makeFixture();
    try {
      const inv = loadContentInventory(fx.opts);
      assert.equal(inv.reports.length, 1);
      assert.equal(inv.learn.length, 2);
      assert.equal(inv.roasts.length, 2);
      assert.equal(inv.briefs.length, 1);
      assert.equal(inv.glossary.length, 3);

      // Canonical trailing-slash parity matching sitemap.xml.ts
      assert.equal(inv.reports[0].path, '/reports/post-quantum-audit/');
      assert.equal(inv.learn[0].path, '/learn/intro-wallets/');
      assert.equal(inv.roasts[0].path, '/signals/evernode-no-pause-roast');
      assert.equal(inv.briefs[0].path, '/briefs/evernode-brief');
      assert.equal(inv.glossary[0].path, '/glossary/#orphan-term');

      // Code-fence headings and fake Term tags must be ignored
      assert.deepEqual(inv.reports[0].headings, ['Real Heading One', 'Real Heading Two']);
      assert.deepEqual(inv.reports[0].termIds, ['pq-switch', 'spec-gap']);
      const depinGuide = inv.learn.find((l) => l.slug === 'depin-host-audit');
      assert.equal(depinGuide.publishedAt, null);
      assert.deepEqual(depinGuide.headings, ['Gate 1 Isolation']);

      // Backlinks & coverage summary
      const summary = computeCoverageSummary(inv);
      assert.equal(summary.learnTracks.beginner.nextStepOrder, 2);
      assert.equal(summary.learnTracks.builder.nextStepOrder, 1);
      assert.equal(summary.learnTracks.skeptic.nextStepOrder, 3);
      assert.equal(summary.glossaryCoverage.orphanTerms.length, 1);
      assert.equal(summary.glossaryCoverage.orphanTerms[0].id, 'orphan-term');
      assert.equal(summary.recentVisualStyles[0].slug, 'evernode-no-pause-roast');

      const specGap = inspectEntry(inv, 'spec-gap');
      assert.equal(specGap.citedBy.length, 3);
      assert.equal(inspectEntry(inv, 'does-not-exist'), null);
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });

  it('tokenizes hyphenated tokens and ranks slug/title hits above body hits', () => {
    const fx = makeFixture();
    try {
      const inv = loadContentInventory(fx.opts);
      const toks = tokenize('ML-DSA-65 audit', { dropStopWords: true });
      assert.ok(toks.includes('ml-dsa-65'));
      assert.ok(toks.includes('ml'));
      assert.ok(toks.includes('dsa'));
      assert.ok(toks.includes('65'));

      const mlHits = searchInventory(inv, 'ml dsa');
      assert.equal(mlHits[0].slug, 'post-quantum-audit');

      const sashHits = searchInventory(inv, 'Sashimono');
      assert.equal(sashHits[0].slug, 'evernode-brief');
      assert.ok(sashHits.some((h) => h.slug === 'evernode-no-pause-roast'));

      const listed = listEntries(inv, { type: 'learn', track: 'skeptic' });
      assert.equal(listed.length, 1);
      assert.equal(listed[0].markdownLink, '[Auditing DePIN Host Security](/learn/depin-host-audit/)');
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });

  it('detects real topic overlap without false-positiving on generic site words', () => {
    const fx = makeFixture();
    try {
      const inv = loadContentInventory(fx.opts);
      const dup = checkTopicOverlapAndLinks(inv, 'Evernode Sashimono Exploit');
      assert.equal(dup.riskLevel, 'HIGH_OVERLAP');
      assert.ok(dup.highOverlap.some((h) => h.slug === 'evernode-brief'));
      assert.ok(dup.internalLinks.articles.length >= 1);

      const generic = checkTopicOverlapAndLinks(inv, 'AI crypto agent token');
      assert.notEqual(generic.riskLevel, 'HIGH_OVERLAP');

      const fresh = checkTopicOverlapAndLinks(inv, 'Subsea fiber cable optical routing');
      assert.equal(fresh.riskLevel, 'CLEAR');
      assert.equal(fresh.continuityHints.nextLearnSteps.skeptic, 3);

      const termLink = checkTopicOverlapAndLinks(inv, 'specification gap formal proof');
      assert.ok(termLink.internalLinks.glossary.some((g) => g.manuscriptTag === '[[spec-gap|Specification Gap]]'));
      assert.ok(termLink.internalLinks.glossary.some((g) => g.mdxTag === '<Term id="spec-gap">Specification Gap</Term>'));
      assert.ok(termLink.internalLinks.glossary.some((g) => g.briefLink === '[Specification Gap](/glossary/#spec-gap)'));
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });
});

describe('editorial:inventory CLI (live repo smoke tests)', () => {
  const cli = path.join(process.cwd(), 'scripts/editorial-cli.mjs');

  it('runs default summary and --json modes cleanly', () => {
    const res = spawnSync('node', [cli, 'inventory'], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /BLOCKING Content Inventory/);
    assert.match(res.stdout, /Learn Tracks & Next Step Order/);

    const jsonRes = spawnSync('node', [cli, 'inventory', '--json'], { encoding: 'utf8' });
    assert.equal(jsonRes.status, 0, jsonRes.stderr);
    const data = JSON.parse(jsonRes.stdout);
    assert.ok(data.counts.reports >= 1);
    assert.ok(data.counts.learn >= 1);
    assert.ok(data.counts.roasts >= 1);
    assert.ok(data.counts.briefs >= 1);
    assert.ok(data.counts.glossary >= 1);
    assert.ok(data.learnTracks && data.reportCategories && data.verdictDistribution && data.glossaryCoverage);
  });

  it('supports --check, --query, --show, --links, and non-zero error for missing slug', () => {
    const checkRes = spawnSync('node', [cli, 'inventory', '--check', 'Evernode Sashimono DePIN pause button', '--json'], {
      encoding: 'utf8',
    });
    assert.equal(checkRes.status, 0, checkRes.stderr);
    const checkData = JSON.parse(checkRes.stdout);
    assert.equal(checkData.riskLevel, 'HIGH_OVERLAP');
    assert.ok(
      checkData.internalLinks.articles.some((a) =>
        a.slug.includes('evernode') || a.slug.includes('auditing-depin-host-security')
      )
    );

    const qRes = spawnSync('node', [cli, 'inventory', '--query', 'x402 NEAR', '--json'], { encoding: 'utf8' });
    assert.equal(qRes.status, 0, qRes.stderr);
    const qHits = JSON.parse(qRes.stdout);
    assert.ok(qHits.some((h) => h.slug.includes('x402')));

    const showRes = spawnSync(
      'node',
      [cli, 'inventory', '--show', 'auditing-depin-host-security-and-governance-kill-switches', '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(showRes.status, 0, showRes.stderr);
    const shown = JSON.parse(showRes.stdout);
    assert.ok(shown.headings.length >= 1);
    assert.ok(shown.termIds.includes('governance-pause-deadlock'));

    const missRes = spawnSync('node', [cli, 'inventory', '--show', 'non-existent-slug-xyz'], { encoding: 'utf8' });
    assert.notEqual(missRes.status, 0);

    const linkRes = spawnSync('node', [cli, 'inventory', '--links', '--type', 'learn', '--track', 'skeptic'], {
      encoding: 'utf8',
    });
    assert.equal(linkRes.status, 0, linkRes.stderr);
    assert.match(linkRes.stdout, /\/learn\/.+\//);
  });
});
