import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from '../scripts/editorial/lib/args.mjs';
import { parseFrontmatter } from '../scripts/editorial/lib/fs-utils.mjs';
import {
  REPORT_FRONTMATTER_ORDER,
  convertManuscriptMarkersToBriefMd,
  convertManuscriptMarkersToMdx,
  parseRoastCaptionFallbacks,
  removeRoastCaptionFallback,
  serializeMdxDocument,
  syncRoastCaptionFallback,
} from '../scripts/editorial/lib/frontmatter.mjs';
import {
  createMdxRecord,
  deleteMdxRecord,
  getMdxRecord,
  listMdxRecords,
  updateMdxRecord,
} from '../scripts/editorial/stores/mdx-store.mjs';
import {
  createEditorialRecord,
  deleteEditorialRecord,
  getEditorialRecord,
  listEditorialRecords,
  updateEditorialRecord,
} from '../scripts/editorial/stores/editorial-store.mjs';
import {
  createGlossaryRecord,
  deleteGlossaryRecord,
  getGlossaryRecord,
  listGlossaryRecords,
  updateGlossaryRecord,
} from '../scripts/editorial/stores/glossary-store.mjs';

function makeCrudFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blocking-crud-'));
  const reportsDir = path.join(root, 'reports');
  const learnDir = path.join(root, 'learn');
  const dataDir = path.join(root, 'data');
  const releasesDir = path.join(root, 'releases');
  const releaseDir = path.join(releasesDir, '2026-12-25');
  const promptsDir = path.join(releaseDir, 'prompts');
  const imagesDir = path.join(root, 'public/images');
  const cartoonsDir = path.join(imagesDir, 'cartoons');
  const glossaryPath = path.join(root, 'terms.json');
  const catalogPath = path.join(root, 'catalog.ts');
  const captionPath = path.join(root, 'roast-caption.ts');

  for (const d of [reportsDir, learnDir, dataDir, promptsDir, cartoonsDir]) {
    fs.mkdirSync(d, { recursive: true });
  }

  fs.writeFileSync(
    glossaryPath,
    JSON.stringify([
      {
        id: 'alpha-term',
        term: 'Alpha Term',
        category: 'AI Agents',
        plain_english: 'Alpha plain definition.',
        cynics_translation: 'Alpha cynic take.',
        related: ['beta-term'],
      },
      {
        id: 'beta-term',
        term: 'Beta Term',
        category: 'Zero-Knowledge',
        plain_english: 'Beta plain definition.',
        cynics_translation: 'Beta cynic take.',
        related: ['alpha-term'],
      },
    ], null, 2)
  );

  fs.writeFileSync(
    captionPath,
    `import type { RoastSignalRecord } from '../server/types';

export const ROAST_CAPTION_FALLBACKS: Record<string, string> = {
  'seed-roast':
    'Kiro\\'s 13-hour wipe proved ambient keys fail.',
};

export function resolveRoastCaption(r: RoastSignalRecord): string {
  return ROAST_CAPTION_FALLBACKS[r.slug] || r.title;
}
`
  );

  fs.writeFileSync(
    path.join(dataDir, 'editorial-2026-12-25.json'),
    JSON.stringify({
      releaseDate: '2026-12-25',
      roastSignals: [
        {
          id: 'roast_seed_roast',
          slug: 'seed-roast',
          title: 'Seed Roast',
          kicker: 'DAILY ROAST · TEST',
          roastBody: 'Plain body with zero markdown.',
          verdictStamp: 'INFRASTRUCTURE COPE',
          xHeatScore: 80,
          caption: "Kiro's 13-hour wipe proved ambient keys fail.",
          cartoonPrompt: '{"task_name":"seed"}',
          mediaR2Key: 'cartoons/seed-roast.jpg',
          mediaType: 'image/jpeg',
          sourceXUrls: [],
          status: 'published',
          publishedAt: '2026-12-25T10:00:00Z',
        },
      ],
      researchBriefs: [],
    }, null, 2)
  );

  fs.writeFileSync(
    path.join(releaseDir, 'direction-a.json'),
    JSON.stringify({
      releaseDate: '2026-12-25',
      roastSignals: [],
      researchBriefs: [],
      glossaryAdditions: [],
    }, null, 2)
  );

  fs.writeFileSync(path.join(cartoonsDir, 'seed-roast.jpg'), 'fakejpg');
  fs.writeFileSync(path.join(promptsDir, 'seed-roast.json'), '{"task_name":"seed"}');

  return {
    root,
    opts: {
      reportsDir,
      learnDir,
      dataDir,
      releasesDir,
      glossaryPath,
      catalogPath,
      captionPath,
      imagesDir,
    },
    cartoonsDir,
    promptsDir,
    releaseDir,
  };
}

describe('args parser upgrades', () => {
  it('supports --key=value, -h, and boolean flags without swallowing positionals', () => {
    const parsed = parseArgs(['report', 'get', '--json', 'my-slug', '--limit=5', '--dry-run=false', '-h']);
    assert.equal(parsed.command, 'report');
    assert.deepEqual(parsed.positionals, ['get', 'my-slug']);
    assert.equal(parsed.flags.json, true);
    assert.equal(parsed.flags.limit, '5');
    assert.equal(parsed.flags['dry-run'], false);
    assert.equal(parsed.flags.help, true);
  });
});

describe('frontmatter & roast-caption helpers', () => {
  it('round-trips serialized MDX frontmatter and ignores fenced code markers', () => {
    const data = {
      title: 'Test Report',
      subtitle: 'Sub',
      category: 'Cat',
      readingTime: '5 min read',
      publishedAt: '2026-12-25',
      keyTakeaways: ['One', 'Two'],
      metrics: [{ label: 'Latency', value: '12ms', delta: 'p95' }],
    };
    const rawBody = 'See [[alpha-term|Alpha]].\n\n```md\n[[beta-term|Stay Literal]]\n```\n';
    const converted = convertManuscriptMarkersToMdx(rawBody);
    assert.ok(converted.includes('<Term id="alpha-term">Alpha</Term>'));
    assert.ok(converted.includes('[[beta-term|Stay Literal]]'));

    const briefConverted = convertManuscriptMarkersToBriefMd(rawBody);
    assert.ok(briefConverted.includes('[Alpha](/glossary/#alpha-term)'));
    assert.ok(briefConverted.includes('[[beta-term|Stay Literal]]'));

    const doc = serializeMdxDocument(data, converted, REPORT_FRONTMATTER_ORDER);
    const parsed = parseFrontmatter(doc, 'test.mdx');
    assert.deepEqual(parsed.data, data);
  });

  it('parses live src/lib/roast-caption.ts and safely updates/removes escaped captions', () => {
    const liveRaw = fs.readFileSync(path.join(process.cwd(), 'src/lib/roast-caption.ts'), 'utf8');
    const liveParsed = parseRoastCaptionFallbacks(liveRaw);
    assert.ok(liveParsed.entries.size >= 14);
    assert.ok(liveParsed.entries.has('scroll-dao-evicts-defi-for-private-ai-chain'));

    const fx = makeCrudFixture();
    try {
      syncRoastCaptionFallback('new-roast', "Builder's \"quoted\" punchline.", { captionPath: fx.opts.captionPath });
      const afterAdd = parseRoastCaptionFallbacks(fs.readFileSync(fx.opts.captionPath, 'utf8'));
      assert.equal(afterAdd.entries.get('new-roast'), "Builder's \"quoted\" punchline.");
      assert.equal(afterAdd.entries.get('seed-roast'), "Kiro's 13-hour wipe proved ambient keys fail.");

      removeRoastCaptionFallback('new-roast', { captionPath: fx.opts.captionPath });
      const afterRm = parseRoastCaptionFallbacks(fs.readFileSync(fx.opts.captionPath, 'utf8'));
      assert.equal(afterRm.entries.has('new-roast'), false);
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });
});

describe('mdx-store CRUD (report & learn)', () => {
  it('supports full report CRUD with validation, auto Term import, catalog sync, and delete guard', () => {
    const fx = makeCrudFixture();
    try {
      // Invalid metric value length (>10) fails atomically with no file written
      assert.throws(
        () =>
          createMdxRecord(
            'report',
            {
              slug: 'bad-report',
              title: 'Bad',
              subtitle: 'S',
              category: 'Cat',
              readingTime: '5 min',
              publishedAt: '2026-12-25',
              keyTakeaways: ['k'],
              metrics: [{ label: 'L', value: '12345678901', delta: 'd' }],
              body: '## Hi\n',
            },
            { opts: fx.opts }
          ),
        /exceeds 10 chars/
      );
      assert.equal(fs.existsSync(path.join(fx.opts.reportsDir, 'bad-report.mdx')), false);

      // Bare <5% MDX hazard and unknown Term fail atomically
      assert.throws(
        () =>
          createMdxRecord(
            'report',
            {
              slug: 'hazard-report',
              title: 'H',
              subtitle: 'S',
              category: 'Cat',
              readingTime: '5 min',
              publishedAt: '2026-12-25',
              keyTakeaways: ['k'],
              metrics: [{ label: 'L', value: '5%', delta: 'd' }],
              body: '## Hi\n\nOverhead is <5% here.\n',
            },
            { opts: fx.opts }
          ),
        /MDX hazard/
      );
      assert.throws(
        () =>
          createMdxRecord(
            'report',
            {
              slug: 'unk-term',
              title: 'U',
              subtitle: 'S',
              category: 'Cat',
              readingTime: '5 min',
              publishedAt: '2026-12-25',
              keyTakeaways: ['k'],
              metrics: [{ label: 'L', value: '5%', delta: 'd' }],
              body: '## Hi\n\nUsing <Term id="nonexistent">X</Term>.\n',
            },
            { opts: fx.opts }
          ),
        /unknown glossary term/
      );

      // Create valid report with --convert-markers
      const created = createMdxRecord(
        'report',
        {
          slug: 'alpha-report',
          title: 'Alpha Report',
          subtitle: 'Deep dive',
          category: 'AI Agents',
          readingTime: '8 min read',
          publishedAt: '2026-12-24',
          keyTakeaways: ['Point A'],
          metrics: [{ label: 'Latency', value: '12ms', delta: 'p95' }],
          body: '## Exec Thesis\n\nExplaining [[alpha-term|Alpha Term]].\n',
        },
        { convertMarkers: true, opts: fx.opts }
      );
      assert.equal(created.catalogUpdated, true);
      assert.ok(fs.readFileSync(fx.opts.catalogPath, 'utf8').includes('alpha-report'));
      assert.ok(fs.readFileSync(created.filePath, 'utf8').includes('import Term from "../../components/editorial/Term.astro";'));

      // Get with body & update
      const got = getMdxRecord('report', 'alpha-report', { includeBody: true, opts: fx.opts });
      assert.ok(got.body.includes('<Term id="alpha-term">Alpha Term</Term>'));
      updateMdxRecord('report', 'alpha-report', { title: 'Alpha Report v2', publishedAt: '2026-12-25' }, { opts: fx.opts });
      assert.equal(listMdxRecords('report', {}, fx.opts).items[0].title, 'Alpha Report v2');

      // Add a learn guide referencing /reports/alpha-report/ to verify inbound delete guard
      createMdxRecord(
        'learn',
        {
          slug: 'learn-ref',
          title: 'Learn Ref',
          track: 'skeptic',
          stepOrder: 1,
          summary: 'Links report',
          duration: '5 min',
          publishedAt: '2026-12-25',
          body: '## Read More\n\nSee [Alpha](/reports/alpha-report/).\n',
        },
        { opts: fx.opts }
      );
      assert.throws(() => deleteMdxRecord('report', 'alpha-report', { opts: fx.opts }), /still referenced/);
      const deleted = deleteMdxRecord('report', 'alpha-report', { force: true, opts: fx.opts });
      assert.equal(deleted.catalogUpdated, true);
      assert.equal(fs.existsSync(path.join(fx.opts.reportsDir, 'alpha-report.mdx')), false);
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });

  it('rejects duplicate learn (track, stepOrder) and compacts steps on delete --reindex', () => {
    const fx = makeCrudFixture();
    try {
      for (const [slug, step] of [['g1', 1], ['g2', 2], ['g3', 3]]) {
        createMdxRecord(
          'learn',
          {
            slug,
            title: `Guide ${step}`,
            track: 'builder',
            stepOrder: step,
            summary: 'S',
            duration: '6 min',
            body: '## Body\n',
          },
          { opts: fx.opts }
        );
      }
      assert.throws(
        () =>
          createMdxRecord(
            'learn',
            { slug: 'dup', title: 'Dup', track: 'builder', stepOrder: 2, summary: 'S', duration: '5 min', body: '## B\n' },
            { opts: fx.opts }
          ),
        /step conflict/
      );

      const del = deleteMdxRecord('learn', 'g2', { reindex: true, opts: fx.opts });
      assert.deepEqual(del.reindexed, [{ slug: 'g3', from: 3, to: 2 }]);
      const listed = listMdxRecords('learn', { track: 'builder' }, fx.opts);
      assert.deepEqual(listed.items.map((i) => [i.slug, i.stepOrder]), [['g1', 1], ['g3', 2]]);
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });
});

describe('editorial-store CRUD (roast & brief)', () => {
  it('supports roast CRUD, plain-JSX leak guard, dry-run, shard sync, caption sync & --with-media', () => {
    const fx = makeCrudFixture();
    try {
      // Plain-JSX leak rejected
      assert.throws(
        () =>
          createEditorialRecord(
            'roast',
            {
              slug: 'leaky-roast',
              title: 'Leaky',
              kicker: 'K',
              roastBody: 'Contains `backticks`.',
              verdictStamp: 'CERTIFIED VAPOR',
              xHeatScore: 50,
              caption: 'Clean cap.',
            },
            { opts: fx.opts }
          ),
        /plain-JSX leak/
      );

      // Dry-run does not modify bundle or caption file
      const dry = createEditorialRecord(
        'roast',
        {
          slug: 'dry-roast',
          title: 'Dry',
          kicker: 'K',
          roastBody: 'Clean body text.',
          verdictStamp: 'SHIPPING CODE',
          xHeatScore: 70,
          caption: 'Dry caption.',
        },
        { dryRun: true, opts: fx.opts }
      );
      assert.equal(dry.dryRun, true);
      assert.equal(getEditorialRecord('roast', 'dry-roast', fx.opts), null);

      // Real create into shard + caption sync
      createEditorialRecord(
        'roast',
        {
          slug: 'fresh-roast',
          title: 'Fresh Roast',
          kicker: 'DAILY ROAST · TEST',
          roastBody: 'Completely plain prose.',
          verdictStamp: 'SHIPPING CODE',
          xHeatScore: 92,
          caption: 'Fresh caption.',
          publishedAt: '2026-12-25T15:00:00Z',
        },
        { shard: 'direction-a.json', opts: fx.opts }
      );
      fs.writeFileSync(path.join(fx.cartoonsDir, 'fresh-roast.jpg'), 'img');
      fs.writeFileSync(path.join(fx.promptsDir, 'fresh-roast.json'), '{"task_name":"fresh"}');
      assert.ok(fs.readFileSync(fx.opts.captionPath, 'utf8').includes('Fresh caption.'));

      // Update syncs bundle, shard & caption
      updateEditorialRecord(
        'roast',
        'fresh-roast',
        { caption: 'Updated caption.', xHeatScore: 98 },
        { syncShards: true, opts: fx.opts }
      );
      assert.equal(getEditorialRecord('roast', 'fresh-roast', fx.opts).xHeatScore, 98);
      assert.ok(fs.readFileSync(fx.opts.captionPath, 'utf8').includes('Updated caption.'));
      const shardAfterUpd = JSON.parse(fs.readFileSync(path.join(fx.releaseDir, 'direction-a.json'), 'utf8'));
      assert.equal(shardAfterUpd.roastSignals[0].caption, 'Updated caption.');

      // Delete with --with-media and --sync-shards cleans everything
      const del = deleteEditorialRecord('roast', 'fresh-roast', { withMedia: true, syncShards: true, opts: fx.opts });
      assert.equal(del.captionRemoved, true);
      assert.equal(del.removedFiles.length, 2);
      assert.equal(fs.existsSync(path.join(fx.cartoonsDir, 'fresh-roast.jpg')), false);
      assert.equal(fs.existsSync(path.join(fx.promptsDir, 'fresh-roast.json')), false);
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });

  it('supports brief CRUD with --convert-markers and glossary validation', () => {
    const fx = makeCrudFixture();
    try {
      assert.throws(
        () =>
          createEditorialRecord(
            'brief',
            {
              slug: 'bad-brief',
              query: 'Bad Brief',
              topicTag: 'TEST',
              verdictBadge: 'SHIPPING',
              xSentimentScore: 50,
              summaryMd: 'Uses <Term id="alpha-term">A</Term>.',
              keyRisks: ['Risk.'],
              sources: ['https://example.org'],
            },
            { opts: fx.opts }
          ),
        /raw <Term> JSX/
      );

      createEditorialRecord(
        'brief',
        {
          slug: 'good-brief',
          query: 'Good Brief',
          topicTag: 'AI',
          verdictBadge: 'PROCEED WITH GUARDRAILS',
          xSentimentScore: 68,
          summaryMd: '## Verdict\n\nSee [[alpha-term|Alpha]].',
          keyRisks: ['Plain risk.'],
          sources: ['https://example.org'],
        },
        { convertMarkers: true, opts: fx.opts }
      );
      const got = getEditorialRecord('brief', 'good-brief', fx.opts);
      assert.ok(got.summaryMd.includes('[Alpha](/glossary/#alpha-term)'));
      updateEditorialRecord('brief', 'good-brief', { xSentimentScore: 72 }, { opts: fx.opts });
      assert.equal(listEditorialRecords('brief', { minScore: 70 }, fx.opts).total, 1);
      deleteEditorialRecord('brief', 'good-brief', { opts: fx.opts });
      assert.equal(getEditorialRecord('brief', 'good-brief', fx.opts), null);
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });
});

describe('glossary-store CRUD', () => {
  it('supports bidirectional create, add/remove related, and clean-related / article delete guards', () => {
    const fx = makeCrudFixture();
    try {
      assert.throws(
        () =>
          createGlossaryRecord(
            {
              id: 'bad-rel',
              term: 'Bad',
              category: 'AI Agents',
              plain_english: 'P',
              cynics_translation: 'C',
              related: ['does-not-exist'],
            },
            { opts: fx.opts }
          ),
        /unknown related id/
      );

      const created = createGlossaryRecord(
        {
          id: 'gamma-term',
          term: 'Gamma Term',
          category: 'AI Agents',
          plain_english: 'Gamma def.',
          cynics_translation: 'Gamma take.',
          related: ['alpha-term'],
        },
        { bidirectional: true, opts: fx.opts }
      );
      assert.deepEqual(created.reciprocatedIn, ['alpha-term']);
      assert.ok(getGlossaryRecord('alpha-term', fx.opts).related.includes('gamma-term'));

      updateGlossaryRecord('gamma-term', { term: 'Gamma v2' }, { addRelated: ['beta-term'], removeRelated: ['alpha-term'], opts: fx.opts });
      const upd = getGlossaryRecord('gamma-term', fx.opts);
      assert.equal(upd.term, 'Gamma v2');
      assert.deepEqual(upd.related, ['beta-term']);

      // Re-add alpha-term -> gamma-term citation in a report to verify article delete guard
      createMdxRecord(
        'report',
        {
          slug: 'cites-gamma',
          title: 'Cites Gamma',
          subtitle: 'S',
          category: 'AI Agents',
          readingTime: '5 min',
          publishedAt: '2026-12-25',
          keyTakeaways: ['K'],
          metrics: [{ label: 'M', value: '1', delta: 'D' }],
          body: '## Thesis\n\nUsing <Term id="gamma-term">Gamma</Term>.\n',
        },
        { opts: fx.opts }
      );
      assert.throws(() => deleteGlossaryRecord('gamma-term', { opts: fx.opts }), /still cited by 1 article/);
      deleteMdxRecord('report', 'cites-gamma', { opts: fx.opts });

      // Peer related[] guard blocks until --clean-related is passed
      assert.throws(() => deleteGlossaryRecord('gamma-term', { opts: fx.opts }), /referenced in related\[\]/);
      const del = deleteGlossaryRecord('gamma-term', { cleanRelated: true, opts: fx.opts });
      assert.deepEqual(del.cleanedRelatedIn, ['alpha-term']);
      assert.equal(getGlossaryRecord('alpha-term', fx.opts).related.includes('gamma-term'), false);
      assert.equal(listGlossaryRecords({ orphan: true }, fx.opts).total, 2);
    } finally {
      fs.rmSync(fx.root, { recursive: true, force: true });
    }
  });
});

describe('content CRUD CLI (live repo read-only & --dry-run smoke tests)', () => {
  const cli = path.join(process.cwd(), 'scripts/editorial-cli.mjs');

  it('handles help, list/filter/sort, get --with-body, and blocks deleting cited glossary term', () => {
    assert.equal(spawnSync('node', [cli, 'content', '--help'], { encoding: 'utf8' }).status, 0);

    const reports = spawnSync('node', [cli, 'report', 'list', '--sort', 'date', '--limit', '3', '--json'], { encoding: 'utf8' });
    assert.equal(reports.status, 0, reports.stderr);
    const rData = JSON.parse(reports.stdout);
    assert.equal(rData.items.length, 3);
    assert.ok(rData.items[0].date >= rData.items[1].date);

    const term = spawnSync('node', [cli, 'glossary', 'get', 'specification-gap', '--json'], { encoding: 'utf8' });
    assert.equal(term.status, 0, term.stderr);
    const tData = JSON.parse(term.stdout);
    assert.ok(tData.citedBy.length >= 1);
    assert.equal(tData.manuscriptTag, '[[specification-gap|Specification Gap]]');

    const delBlocked = spawnSync('node', [cli, 'glossary', 'delete', 'specification-gap', '--dry-run'], { encoding: 'utf8' });
    assert.notEqual(delBlocked.status, 0);
    assert.match(delBlocked.stderr, /still cited by/);

    const roasts = spawnSync('node', [cli, 'roast', 'list', '--verdict', 'SHIPPING CODE', '--json'], { encoding: 'utf8' });
    assert.equal(roasts.status, 0, roasts.stderr);
    const roastData = JSON.parse(roasts.stdout);
    assert.ok(roastData.items.length >= 1);
    assert.ok(roastData.items.every((r) => r.verdictStamp === 'SHIPPING CODE'));

    const guide = spawnSync(
      'node',
      [cli, 'learn', 'get', 'auditing-depin-host-security-and-governance-kill-switches', '--with-body', '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(guide.status, 0, guide.stderr);
    assert.ok(JSON.parse(guide.stdout).body.length > 100);

    const briefs = spawnSync(
      'node',
      [cli, 'content', 'brief', 'list', '--min-score', '60', '--sort', 'score', '--order', 'desc', '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(briefs.status, 0, briefs.stderr);
    const bData = JSON.parse(briefs.stdout);
    assert.ok(bData.items.length >= 1);
    for (let i = 1; i < bData.items.length; i++) {
      assert.ok(bData.items[i - 1].xSentimentScore >= bData.items[i].xSentimentScore);
    }
  });
});
