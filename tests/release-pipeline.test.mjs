import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCHEMA_SQL_PATH } from '../scripts/editorial/lib/config.mjs';
import {
  computeMissingColumnMigrations,
  parseSchemaTableColumns,
  splitSchemaSqlStatements,
} from '../scripts/editorial/lib/d1-migrate.mjs';
import {
  buildD1BatchStatements,
  computeFileMd5,
  normalizeEtag,
  selectChangedR2Uploads,
} from '../scripts/editorial/commands/sync.mjs';
import {
  computeNextReleaseTag,
  computeReleaseDiff,
  parseRollbackAnchorsFromLedger,
  prependReleaseEntryToLedger,
  renderReleaseEntryMarkdown,
} from '../scripts/editorial/lib/release-notes.mjs';
import {
  parseActiveWorkerVersionId,
  parseD1Bookmark,
  parseDeployedVersionId,
  verifyLiveHttpEndpoints,
} from '../scripts/editorial/lib/release-checks.mjs';

describe('d1-migrate', () => {
  it('parses real schema.sql and computes idempotent ADD COLUMN migrations', () => {
    const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
    const tables = parseSchemaTableColumns(schemaSql);
    assert.equal(tables.length, 7);
    const roastTable = tables.find((t) => t.table === 'roast_signals');
    assert.ok(roastTable);
    assert.ok(roastTable.columns.some((c) => c.name === 'caption'));
    assert.ok(roastTable.columns.some((c) => c.name === 'origin'));
    assert.ok(roastTable.columns.some((c) => c.name === 'source_x_urls'));

    const legacyCols = new Map([
      [
        'roast_signals',
        new Set(roastTable.columns.filter((c) => c.name !== 'caption').map((c) => c.name)),
      ],
    ]);
    const migrations = computeMissingColumnMigrations(tables, legacyCols);
    assert.equal(migrations.length, 1);
    assert.equal(migrations[0].sql, 'ALTER TABLE roast_signals ADD COLUMN caption TEXT;');

    const currentCols = new Map([
      ['roast_signals', new Set(roastTable.columns.map((c) => c.name))],
    ]);
    assert.deepEqual(computeMissingColumnMigrations(tables, currentCols), []);

    const unsafeTables = parseSchemaTableColumns(
      'CREATE TABLE IF NOT EXISTS demo (id TEXT PRIMARY KEY, required_col TEXT NOT NULL);'
    );
    assert.throws(
      () => computeMissingColumnMigrations(unsafeTables, new Map([['demo', new Set(['id'])]])),
      /without a DEFAULT/
    );
  });

  it('splits real schema.sql into CREATE TABLE and post-migration index phases', () => {
    const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
    const { createTableSqls, postMigrateSqls } = splitSchemaSqlStatements(schemaSql);
    assert.equal(createTableSqls.length, 7);
    assert.ok(createTableSqls.every((s) => /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/i.test(s)));
    assert.equal(postMigrateSqls.length, 9);
    assert.ok(postMigrateSqls.every((s) => /^CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\b/i.test(s)));
  });

  it('sync buildD1BatchStatements encodes native object cartoonPrompt and avoids literal "null"', () => {
    const stmts = buildD1BatchStatements(
      [
        {
          id: 'r1',
          slug: 's1',
          title: 'T',
          kicker: 'K',
          roastBody: 'B',
          verdictStamp: 'CERTIFIED VAPOR',
          xHeatScore: 80,
          caption: 'Cap',
          cartoonPrompt: { task_name: 'demo' },
          mediaR2Key: null,
          sourceXUrls: [],
          status: 'published',
          publishedAt: '2026-12-25',
        },
      ],
      [
        {
          id: 'b1',
          slug: 'bs1',
          query: 'Virtuals Audit',
          topicTag: 'AI',
          verdictBadge: 'MIXED EXECUTION',
          summaryMd: 'S',
          xSentimentScore: 50,
          keyRisks: [],
          telemetry: {},
          isPublic: true,
          isListed: true,
          authorUserId: null,
          createdAt: '2026-12-25',
        },
      ]
    );
    assert.equal(stmts[0].params.includes('null'), false);
    assert.deepEqual(JSON.parse(stmts[0].params[8]), { task_name: 'demo', caption: 'Cap' });
    assert.equal(stmts[1].params[3], 'virtuals audit');
    assert.equal(stmts[1].params.includes('null'), false);
  });
});

describe('Git-tag release notes & RELEASES.md ledger', () => {
  it('computes collision-free release tags', () => {
    const now = new Date('2027-01-02T12:00:00Z');
    assert.equal(computeNextReleaseTag([], now), 'release/2027-01-02');
    assert.equal(computeNextReleaseTag(['release/2027-01-02'], now), 'release/2027-01-02.2');
    assert.equal(computeNextReleaseTag(['release/2027-01-02', 'release/2027-01-02.2'], now), 'release/2027-01-02.3');
  });

  it('classifies changed paths, renders entry markdown, prepends ledger, and round-trips rollback anchors', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blocking-ledger-'));
    const reportsDir = path.join(root, 'reports');
    const learnDir = path.join(root, 'learn');
    const roastsDir = path.join(root, 'roasts');
    const briefsDir = path.join(root, 'briefs');
    const glossaryPath = path.join(root, 'terms.json');
    const ledgerPath = path.join(root, 'RELEASES.md');
    for (const d of [reportsDir, learnDir, roastsDir, briefsDir]) fs.mkdirSync(d, { recursive: true });

    try {
      fs.writeFileSync(
        path.join(reportsDir, 'new-report.mdx'),
        '---\ntitle: "New Report"\ncategory: "AI"\nreadingTime: "8 min read"\npublishedAt: "2027-01-02"\nkeyTakeaways: ["a"]\nmetrics: [{"label":"x","value":"1","delta":"d"}]\n---\n\nBody\n'
      );
      fs.writeFileSync(
        path.join(roastsDir, 'new-roast.json'),
        JSON.stringify({ slug: 'new-roast', title: 'New Roast', verdictStamp: 'SHIPPING CODE', xHeatScore: 90, publishedAt: '2027-01-02T00:00:00Z' })
      );
      fs.writeFileSync(glossaryPath, JSON.stringify([]));

      const diff = computeReleaseDiff({
        sinceRef: 'release/2027-01-01',
        opts: {
          reportsDir,
          learnDir,
          roastsDir,
          briefsDir,
          glossaryPath,
          changedPaths: [
            { status: 'A', filePath: 'src/content/reports/new-report.mdx' },
            { status: 'A', filePath: 'src/content/roasts/new-roast.json' },
            { status: 'M', filePath: 'src/server/routes/public.ts' },
          ],
        },
      });
      assert.equal(diff.releaseKind, 'content+platform');
      assert.equal(diff.reports.added.length, 1);
      assert.equal(diff.roasts.added.length, 1);
      assert.deepEqual(diff.platformFiles, ['src/server/routes/public.ts']);

      const noopDiff = computeReleaseDiff({
        sinceRef: 'release/2027-01-02',
        opts: { reportsDir, learnDir, roastsDir, briefsDir, glossaryPath, changedPaths: [] },
      });
      assert.equal(noopDiff.releaseKind, 'noop');

      const glossaryDiff = computeReleaseDiff({
        sinceRef: 'release/2027-01-02',
        opts: {
          reportsDir,
          learnDir,
          roastsDir,
          briefsDir,
          glossaryPath,
          changedPaths: [{ status: 'M', filePath: 'src/content/glossary/terms.json' }],
        },
      });
      assert.equal(glossaryDiff.releaseKind, 'content');
      assert.equal(glossaryDiff.glossary.updated, true);

      const older = renderReleaseEntryMarkdown(diff, {
        releaseTag: 'release/2027-01-01',
        workerVersionId: 'old-ver-1111',
        gitCommit: '1111111',
        rollbackAnchor: { previousWorkerVersionId: 'older-ver-0000', capturedAtUtc: '2027-01-01T00:00:00Z' },
      });
      const newer = renderReleaseEntryMarkdown(diff, {
        releaseTag: 'release/2027-01-02',
        workerVersionId: 'new-ver-2222',
        gitCommit: '2222222',
        liveHttp: { origin: 'https://blocking.net', passed: 10, checked: 10 },
        rollbackAnchor: {
          previousWorkerVersionId: 'old-ver-1111',
          d1Bookmark: 'bm-abc-123',
          capturedAtUtc: '2027-01-02T00:00:00Z',
        },
      });

      prependReleaseEntryToLedger(ledgerPath, older);
      prependReleaseEntryToLedger(ledgerPath, newer);
      const ledgerMd = fs.readFileSync(ledgerPath, 'utf8');
      assert.ok(ledgerMd.indexOf('## Release release/2027-01-02') < ledgerMd.indexOf('## Release release/2027-01-01'));

      assert.deepEqual(parseRollbackAnchorsFromLedger(ledgerMd), {
        releaseTag: 'release/2027-01-02',
        workerVersionId: 'new-ver-2222',
        previousWorkerVersionId: 'old-ver-1111',
        d1Bookmark: 'bm-abc-123',
        capturedAtUtc: '2027-01-02T00:00:00Z',
      });
      assert.equal(parseRollbackAnchorsFromLedger(ledgerMd, 'release/2027-01-01').previousWorkerVersionId, 'older-ver-0000');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('release-checks', () => {
  it('extracts deployed Worker Version ID, active version, and D1 bookmark', () => {
    assert.equal(
      parseDeployedVersionId('  Current Version ID: 7856d1c8-3e74-4060-a3e8-c4981d14c498\n'),
      '7856d1c8-3e74-4060-a3e8-c4981d14c498'
    );
    const depOut = '\x1b[32mLoading...\x1b[0m\n' + JSON.stringify({
      deployments: [{ versions: [{ version_id: '339a7999-8e8e-4bef-bc82-ac67b593ab3b', percentage: 100 }] }],
    });
    assert.equal(parseActiveWorkerVersionId(depOut), '339a7999-8e8e-4bef-bc82-ac67b593ab3b');
    assert.equal(parseD1Bookmark('\x1b[36mFetching\x1b[0m\n{"bookmark":"bm-1"}'), 'bm-1');
  });

  it('verifies live HTTP endpoints including SVG fallback rejection', async () => {
    const diff = {
      totals: { reports: 13, learn: 15, glossary: 88 },
      reports: { added: [{ slug: 'r1' }], updated: [] },
      learn: { added: [{ slug: 'l1' }], updated: [] },
      roasts: { added: [{ slug: 's1' }], updated: [] },
      briefs: { added: [{ slug: 'b1' }], updated: [] },
    };
    const roasts = [{ slug: 's1', mediaR2Key: 'cartoons/s1.jpg' }];
    const briefs = [{ slug: 'b1' }];

    const makeMockFetch = (overrides = {}) => async (url) => {
      const p = new URL(url).pathname;
      if (overrides[p]) return overrides[p]();
      if (p === '/api/health') return new Response(JSON.stringify({ ok: true, service: 'blocking-net' }), { status: 200 });
      if (p === '/llms.txt') {
        return new Response('Deep Dive Reports (13 Monographs)\nLearn Hub (15 Guided Lessons)\nGlossary (88 Terms)', { status: 200 });
      }
      if (p === '/sitemap.xml') return new Response('<urlset></urlset>', { status: 200 });
      if (p === '/about/') return new Response('<section id="scoring-verdicts"></section>', { status: 200 });
      if (p === '/api/media/cartoons/s1.jpg') {
        return new Response('jpeg', { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      return new Response('ok', { status: 200 });
    };

    const ok = await verifyLiveHttpEndpoints({ diff, roasts, briefs, fetchImpl: makeMockFetch() });
    assert.equal(ok.ok, true);

    const aboutFail = await verifyLiveHttpEndpoints({
      diff,
      roasts,
      briefs,
      fetchImpl: makeMockFetch({
        '/about/': () => new Response('<html>no anchor</html>', { status: 200 }),
      }),
    });
    assert.equal(aboutFail.ok, false);
    assert.match(aboutFail.failures[0].reason, /scoring-verdicts/);

    const svgFail = await verifyLiveHttpEndpoints({
      diff,
      roasts,
      briefs,
      fetchImpl: makeMockFetch({
        '/api/media/cartoons/s1.jpg': () => new Response('<svg/>', { status: 200, headers: { 'content-type': 'image/svg+xml' } }),
      }),
    });
    assert.equal(svgFail.ok, false);
    assert.match(svgFail.failures[0].reason, /raster image/);
  });
});

describe('incremental R2 MD5/ETag diff', () => {
  it('selects only missing or modified files unless forceUpload is enabled', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocking-r2-diff-'));
    try {
      const fSame = path.join(dir, 'same.jpg');
      const fChanged = path.join(dir, 'changed.jpg');
      const fNew = path.join(dir, 'new.jpg');
      fs.writeFileSync(fSame, 'same-bytes');
      fs.writeFileSync(fChanged, 'new-bytes');
      fs.writeFileSync(fNew, 'brand-new');

      assert.equal(normalizeEtag(' "ABC123" '), 'abc123');
      const sameMd5 = computeFileMd5(fSame);
      const files = [
        { key: 'cartoons/same.jpg', fullPath: fSame },
        { key: 'cartoons/changed.jpg', fullPath: fChanged },
        { key: 'cartoons/new.jpg', fullPath: fNew },
      ];
      const existing = [
        { key: 'cartoons/same.jpg', etag: `"${sameMd5.toUpperCase()}"` },
        { key: 'cartoons/changed.jpg', etag: '00000000000000000000000000000000' },
      ];

      const res = selectChangedR2Uploads(files, existing);
      assert.deepEqual(res.skipped.map((x) => x.key), ['cartoons/same.jpg']);
      assert.deepEqual(res.toUpload.map((x) => x.key), ['cartoons/changed.jpg', 'cartoons/new.jpg']);
      assert.equal(selectChangedR2Uploads(files, existing, { forceUpload: true }).toUpload.length, 3);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('zero-arg editorial:notes, editorial:release & editorial:rollback CLI', () => {
  const cli = path.join(process.cwd(), 'scripts/editorial-cli.mjs');

  it('runs zero-arg notes, release --dry-run --deploy, and rollback preview cleanly', () => {
    const notesRes = spawnSync('node', [cli, 'notes', '--json'], { encoding: 'utf8' });
    assert.equal(notesRes.status, 0, notesRes.stderr);
    const diff = JSON.parse(notesRes.stdout);
    const expectedRoasts = fs.readdirSync(path.join(process.cwd(), 'src/content/roasts')).filter((f) => f.endsWith('.json')).length;
    const expectedBriefs = fs.readdirSync(path.join(process.cwd(), 'src/content/briefs')).filter((f) => f.endsWith('.json')).length;
    assert.equal(diff.totals.roasts, expectedRoasts);
    assert.equal(diff.totals.briefs, expectedBriefs);

    const dryDeploy = spawnSync('node', [cli, 'release', '--dry-run', '--deploy'], { encoding: 'utf8' });
    assert.equal(dryDeploy.status, 0, dryDeploy.stderr);
    assert.match(dryDeploy.stdout, /Git clean-tree gate/);
    assert.match(dryDeploy.stdout, /Capture rollback anchor/);
    assert.match(dryDeploy.stdout, /Remote additive D1\/R2/);
    assert.match(dryDeploy.stdout, /Remote post-deploy prune-only/);
    assert.match(dryDeploy.stdout, /Prepend release\//);

    const rbPreview = spawnSync('node', [cli, 'rollback'], { encoding: 'utf8' });
    assert.equal(rbPreview.status, 0, rbPreview.stderr);
    assert.match(rbPreview.stdout, /DRY-RUN.*BLOCKING Rollback Plan \(from release\/20\d\d-\d\d-\d\d/);
    assert.match(rbPreview.stdout, /"version_id":"[0-9a-f-]{8,}"/);

    const rbPinned = spawnSync('node', [cli, 'rollback', '--tag', 'release/2027-01-01'], { encoding: 'utf8' });
    assert.equal(rbPinned.status, 0, rbPinned.stderr);
    assert.match(rbPinned.stdout, /339a7999-8e8e-4bef-bc82-ac67b593ab3b/);
  });

  it('refuses --deploy on dirty working tree cleanly without mutating files', () => {
    const status = spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' });
    if (!status.stdout.trim()) return;
    const res = spawnSync('node', [cli, 'release', '--deploy'], { encoding: 'utf8' });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /dirty Git working tree/);
  });
});
