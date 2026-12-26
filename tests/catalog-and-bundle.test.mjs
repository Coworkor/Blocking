import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogParity } from '../scripts/editorial/commands/catalog.mjs';
import { cmdSync } from '../scripts/editorial/commands/sync.mjs';
import { verifyReleaseBundle } from '../scripts/editorial/verifiers/release-bundle.mjs';

describe('catalog parity', () => {
  it('detects swapped per-entry dates, tracks, and stepOrders', () => {
    const expected = {
      reports: [
        { slug: 'a', title: 'Title A', category: 'Cat', readingTime: '5 min', publishedAt: '2026-12-22' },
        { slug: 'b', title: 'Title B', category: 'Cat', readingTime: '5 min', publishedAt: '2026-12-21' },
      ],
      learn: [
        { slug: 'l1', track: 'beginner', stepOrder: 1, title: 'L1', publishedAt: '2026-12-22' },
      ],
    };
    const swapped = `
export const REPORT_CATALOG = [
  { slug: 'a', title: 'Title A', category: 'Cat', readingTime: '5 min', publishedAt: '2026-12-21' },
  { slug: 'b', title: 'Title B', category: 'Cat', readingTime: '5 min', publishedAt: '2026-12-22' },
];
export const LEARN_CATALOG = [
  { slug: 'l1', track: 'skeptic', stepOrder: 2, title: 'L1', publishedAt: '2026-12-21' },
];`;
    const errs = checkCatalogParity(expected, swapped);
    assert.ok(errs.some((e) => e.includes("'a' publishedAt mismatch")));
    assert.ok(errs.some((e) => e.includes("'b' publishedAt mismatch")));
    assert.ok(errs.some((e) => e.includes("'l1' track mismatch")));
    assert.ok(errs.some((e) => e.includes("'l1' stepOrder mismatch")));
  });
});

describe('release-bundle verifier', () => {
  it('enforces bannedLegacyTokens, duplicate slugs, missing prompts, and caption hygiene', () => {
    const errors = [];
    verifyReleaseBundle({
      editorialPath: 'src/data/editorial-2099-01-01.json',
      editorial: {
        releaseDate: '2026-12-22',
        roastSignals: [
          {
            id: 'r1',
            slug: 'missing-prompt-slug',
            title: 'T',
            kicker: 'K',
            roastBody: 'Plain text body.',
            verdictStamp: 'CERTIFIED VAPOR',
            xHeatScore: 50,
            caption: 'Bad *italic* file:///x',
            mediaR2Key: 'cartoons/missing.jpg',
            sourceXUrls: [],
          },
          {
            id: 'r2',
            slug: 'missing-prompt-slug',
            title: 'T2',
            kicker: 'K',
            roastBody: 'Plain text body.',
            verdictStamp: 'CERTIFIED VAPOR',
            xHeatScore: 50,
            caption: 'Clean caption.',
            mediaR2Key: 'cartoons/missing.jpg',
            sourceXUrls: [],
          },
        ],
        researchBriefs: [
          {
            id: 'b1',
            slug: 'bs',
            query: 'q',
            topicTag: 't',
            verdictBadge: 'SHIPPING',
            xSentimentScore: 50,
            keyRisks: ['Clean risk.'],
            telemetry: { sources: ['arXiv:2606.26028'] },
            summaryMd: 'Ok',
          },
        ],
      },
      byId: new Map(),
      ledger: { data: { bannedLegacyTokens: ['arXiv:2606.26028'] } },
      errors,
      warnings: [],
    });
    assert.ok(errors.some((e) => e.includes('Duplicate roast slug')));
    assert.ok(errors.some((e) => e.includes('Missing cartoon prompt file')));
    assert.ok(errors.some((e) => e.includes('caption renders as plain JSX')));
    assert.ok(errors.some((e) => e.includes('file://')));
    assert.ok(errors.some((e) => e.includes('banned legacy token')));
  });
});

describe('sync safety guards', () => {
  it('skips SQL disk writes on --dry-run and refuses empty-bundle --prune before writing SQL', () => {
    const tmpJson = path.join(os.tmpdir(), `blocking-empty-${Date.now()}.json`);
    const seedPath = path.join(process.cwd(), 'scripts/seed-2099-12-30.sql');
    fs.writeFileSync(tmpJson, JSON.stringify({ releaseDate: '2099-12-30', roastSignals: [], researchBriefs: [] }));
    try {
      cmdSync({ file: tmpJson, 'dry-run': true });
      assert.equal(fs.existsSync(seedPath), false);
      assert.throws(() => cmdSync({ file: tmpJson, 'skip-d1': true, prune: true }), /Refusing --prune media sync/);
      assert.equal(fs.existsSync(seedPath), false);
      assert.throws(() => cmdSync({ file: tmpJson, 'skip-media': true, prune: true }), /Refusing to prune all roast_signals/);
      assert.equal(fs.existsSync(seedPath), false);
    } finally {
      fs.rmSync(tmpJson, { force: true });
      fs.rmSync(seedPath, { force: true });
    }
  });
});
