import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogParity } from '../scripts/editorial/commands/catalog.mjs';
import { cmdSync } from '../scripts/editorial/commands/sync.mjs';
import { verifyEditorialCollections } from '../scripts/editorial/verifiers/editorial-content.mjs';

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

describe('editorial-content verifier (per-slug JSON)', () => {
  it('enforces filename/slug match, duplicate slugs, cartoonPrompt schema, caption hygiene, and forbidden URLs', () => {
    const errors = [];
    verifyEditorialCollections({
      roastFiles: [
        {
          slug: 'wrong-filename',
          file: 'wrong-filename.json',
          data: {
            id: 'r1',
            slug: 'actual-slug',
            title: 'T',
            kicker: 'K',
            roastBody: 'Plain text body.',
            verdictStamp: 'CERTIFIED VAPOR',
            xHeatScore: 50,
            caption: 'Bad *italic* file:///x',
            mediaR2Key: 'cartoons/missing.jpg',
            cartoonPrompt: { task_name: 'only-one-key' },
            sourceXUrls: [],
          },
        },
        {
          slug: 'actual-slug',
          file: 'actual-slug.json',
          data: {
            id: 'r2',
            slug: 'actual-slug',
            title: 'T2',
            kicker: 'K',
            roastBody: 'Plain text body.',
            verdictStamp: 'CERTIFIED VAPOR',
            xHeatScore: 50,
            caption: 'Clean caption.',
            mediaR2Key: 'cartoons/missing.jpg',
            cartoonPrompt: {
              task_name: 't',
              intent_and_usage: 'u',
              visual_concept: 'v',
              core_elements: ['e'],
              other_requirements: {
                style: 's',
                composition: 'c',
                typography_and_lettering: 'l',
                text_accuracy: 'a',
              },
            },
            sourceXUrls: [],
          },
        },
      ],
      briefFiles: [
        {
          slug: 'bs',
          file: 'bs.json',
          data: {
            id: 'b1',
            slug: 'bs',
            query: 'q',
            topicTag: 't',
            verdictBadge: 'SHIPPING',
            xSentimentScore: 50,
            keyRisks: ['Clean risk.'],
            telemetry: { sources: ['Verified source'] },
            summaryMd: 'Ok',
          },
        },
      ],
      byId: new Map(),
      imagesDir: os.tmpdir(),
      errors,
      warnings: [],
    });
    assert.ok(errors.some((e) => e.includes('basename does not match slug')));
    assert.ok(errors.some((e) => e.includes('Duplicate roast slug')));
    assert.ok(errors.some((e) => e.includes('cartoonPrompt missing or empty required field')));
    assert.ok(errors.some((e) => e.includes('caption renders as plain JSX')));
    assert.ok(errors.some((e) => e.includes('file://')));
  });
});

describe('sync safety guards (zero-seed-SQL)', () => {
  it('supports --dry-run and refuses empty-collection --prune', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'blocking-empty-sync-'));
    const roastsDir = path.join(tmp, 'roasts');
    const briefsDir = path.join(tmp, 'briefs');
    fs.mkdirSync(roastsDir, { recursive: true });
    fs.mkdirSync(briefsDir, { recursive: true });
    try {
      cmdSync({ roastsDir, briefsDir, 'dry-run': true });
      assert.throws(() => cmdSync({ roastsDir, briefsDir, 'skip-d1': true, prune: true }), /Refusing --prune media sync/);
      assert.throws(() => cmdSync({ roastsDir, briefsDir, 'skip-media': true, prune: true }), /Refusing to prune all roast_signals/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
