/**
 * One-command editorial release orchestrator (`editorial:release`) and
 * automated Release Notes generator (`editorial:notes`).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { DATA_DIR, RELEASES_DIR, ROOT } from '../lib/config.mjs';
import { findLatestEditorialJson } from '../lib/fs-utils.mjs';
import { checkCfAuth } from '../lib/cf-exec.mjs';
import { computeReleaseDiff, renderReleaseNotesMarkdown } from '../lib/release-notes.mjs';
import { parseDeployedVersionId, verifyLiveStorage } from '../lib/release-checks.mjs';
import { cmdPreflight } from './preflight.mjs';
import { cmdAssemble } from './assemble.mjs';
import { cmdSyncCatalog } from './catalog.mjs';
import { cmdSync } from './sync.mjs';

function readGitShortSha() {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!sha) return null;
    const statusOut = execFileSync('git', ['status', '--porcelain'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const dirtyLines = statusOut
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.endsWith('/RELEASE-NOTES.md') && !l.endsWith(' RELEASE-NOTES.md'));
    return dirtyLines.length > 0 ? `${sha}+dirty` : sha;
  } catch {
    return null;
  }
}

function runInherited(cmd, args, { env = process.env, label } = {}) {
  console.log(`\n==> ${label || `${cmd} ${args.join(' ')}`}`);
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env });
  if (res.status !== 0) {
    throw new Error(`${label || cmd} failed with exit code ${res.status ?? 'unknown'}`);
  }
}

function runCfDeployCapturing(message) {
  console.log('\n==> Deploying Worker to Cloudflare (blocking.net)');
  const res = spawnSync(
    'pnpm',
    ['exec', 'cf', 'deploy', '--force', '--message', message],
    {
      cwd: ROOT,
      env: { ...process.env, CI: 'true' },
      encoding: 'utf8',
    }
  );
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) {
    throw new Error(`cf deploy failed with exit code ${res.status ?? 'unknown'}`);
  }
  return parseDeployedVersionId(`${res.stdout || ''}\n${res.stderr || ''}`);
}

function printLiveCheck(result) {
  console.log(`\n=== Live Storage Check (${result.target}) ===`);
  console.log(
    `D1: roasts=${result.d1.roasts}/${result.expected.roasts} | max-block briefs=${result.d1.maxBlockBriefs}/${result.expected.briefs} | captions=${result.d1.roastsWithCaption} | sourced=${result.d1.roastsWithSources}`
  );
  if (result.r2) {
    console.log(
      `R2: cartoons=${result.r2.total} | missing=${result.r2.missingKeys.length} | orphans=${result.r2.orphanKeys.length}`
    );
  }
  if (result.ok) {
    console.log('Storage parity: PASS');
  } else {
    console.error('Storage parity: FAIL');
    for (const m of result.mismatches) console.error(` - ${m}`);
  }
}

function printReleaseHelp() {
  console.log(`BLOCKING One-Command Release Orchestrator & Release Notes

Usage:
  pnpm run editorial:release -- [options]
  pnpm run editorial:notes -- [--date YYYY-MM-DD] [--prev YYYY-MM-DD] [--write] [--out <path>] [--json]

Release Flags:
  --date <YYYY-MM-DD>   Target release date (defaults to latest editorial-YYYY-MM-DD.json)
  --dry-run             Preview exact pipeline steps & Release Notes diff (zero writes/deploys)
  --deploy              Also sync remote D1/R2, run cf deploy, verify live storage & write notes
  --notes               Write src/data/releases/<date>/RELEASE-NOTES.md after local rehearsal
  --merge-glossary      Merge glossaryAdditions during assemble step
  --skip-assemble       Skip re-assembling direction-*.json shards
  --skip-media          Skip R2 cartoon uploads / R2 checks during sync & smoke checks
  --skip-tests          Skip pnpm test
  --skip-check          Skip pnpm run check
  --check-live          Only run D1/R2 parity check (--remote for production)
  --remote              Target production D1/R2 with --check-live
  --message "<text>"    Custom cf deploy version message
  --json                Emit JSON for --check-live or notes
  --help, -h            Show this help

Examples:
  pnpm run editorial:notes -- --date 2026-12-25 --write
  pnpm run editorial:release -- --date 2026-12-25 --dry-run
  pnpm run editorial:release -- --date 2026-12-25 --check-live --remote
  pnpm run editorial:release -- --date 2026-12-25 --deploy --skip-media`);
}

function buildDefaultDeployMessage(diff) {
  const parts = [];
  if (diff.reports.added.length) parts.push(`${diff.reports.added.length} report(s)`);
  if (diff.learn.added.length) parts.push(`${diff.learn.added.length} learn guide(s)`);
  if (diff.roasts.added.length) parts.push(`${diff.roasts.added.length} roast(s)`);
  if (diff.briefs.added.length) parts.push(`${diff.briefs.added.length} brief(s)`);
  if (diff.glossary.added.length) parts.push(`${diff.glossary.added.length} glossary term(s)`);
  const summary = parts.length ? parts.join(', ') : 'content & pipeline polish';
  return `Release ${diff.releaseDate}: ${summary}`;
}

export function cmdReleaseNotes(flags = {}) {
  if (flags.help || flags.h) {
    printReleaseHelp();
    return;
  }
  const date = typeof flags.date === 'string' ? flags.date : undefined;
  const prevDate = typeof flags.prev === 'string' ? flags.prev : undefined;
  const diff = computeReleaseDiff({ date, prevDate });

  if (flags.json) {
    console.log(JSON.stringify(diff, null, 2));
    return;
  }

  const md = renderReleaseNotesMarkdown(diff, { gitCommit: readGitShortSha() });
  const outPath =
    typeof flags.out === 'string'
      ? path.resolve(ROOT, flags.out)
      : flags.write
        ? path.join(RELEASES_DIR, diff.releaseDate, 'RELEASE-NOTES.md')
        : null;

  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, md, 'utf8');
    console.log(`Wrote release notes: ${path.relative(ROOT, outPath)}`);
  } else {
    process.stdout.write(md);
  }
}

export function cmdRelease(flags = {}) {
  if (flags.help || flags.h) {
    printReleaseHelp();
    return;
  }

  const dateFlag = typeof flags.date === 'string' ? flags.date : undefined;
  const editorialPath = findLatestEditorialJson(dateFlag);
  if (!editorialPath) {
    throw new Error('No editorial-YYYY-MM-DD.json bundle found in src/data/.');
  }
  const editorialRelPath = path.relative(ROOT, editorialPath);
  const releaseDate =
    dateFlag ||
    path.basename(editorialPath).match(/editorial-(\d{4}-\d{2}-\d{2})\.json/)?.[1] ||
    'release';

  if (flags['check-live']) {
    const res = verifyLiveStorage({
      editorialPath,
      useRemote: Boolean(flags.remote),
      skipMedia: Boolean(flags['skip-media']),
    });
    if (flags.json) console.log(JSON.stringify(res, null, 2));
    else printLiveCheck(res);
    if (!res.ok) process.exit(1);
    return;
  }

  const doDeploy = Boolean(flags.deploy);
  const writeNotes = Boolean(flags.notes || flags['write-notes'] || doDeploy);
  const skipMedia = Boolean(flags['skip-media']);
  const skipAssemble = Boolean(flags['skip-assemble']);
  const skipTests = Boolean(flags['skip-tests']);
  const skipCheck = Boolean(flags['skip-check']);
  const dryRun = Boolean(flags['dry-run']);

  if (dryRun) {
    const diff = computeReleaseDiff({ date: releaseDate });
    const steps = [
      `1. Preflight check (--date ${releaseDate})${doDeploy ? ' + verify cf auth' : ''}`,
      skipAssemble ? '2. Assemble shards (skipped)' : `2. Assemble direction-*.json shards (${releaseDate}) + update catalog.ts`,
      `3. Quality gates: ${skipTests ? 'tests skipped' : 'pnpm test'}, ${skipCheck ? 'astro check skipped' : 'pnpm run check'}, tsc --noEmit`,
      `4. Local D1${skipMedia ? '' : '/R2'} sync + auto-migration + prune (${editorialRelPath})`,
      `5. Astro build + editorial:verify:all --date ${releaseDate}`,
      `6. Local D1${skipMedia ? '' : '/R2'} smoke check`,
      ...(doDeploy
        ? [
            `7. Remote D1${skipMedia ? '' : '/R2'} sync + auto-migration + prune (${editorialRelPath})`,
            '8. Cloudflare Workers deploy (`cf deploy --force`)',
            `9. Remote D1${skipMedia ? '' : '/R2'} live parity smoke check`,
          ]
        : ['7. Production deploy skipped (pass --deploy to ship live)']),
      writeNotes
        ? `${doDeploy ? 10 : 8}. Write src/data/releases/${releaseDate}/RELEASE-NOTES.md`
        : `${doDeploy ? 10 : 8}. Release notes skipped (pass --notes to write)`,
    ];
    console.log(`=== [DRY-RUN] BLOCKING Release Plan (${releaseDate}) ===`);
    for (const s of steps) console.log(`  ${s}`);
    console.log(
      `\nDiff vs ${diff.prevReleaseDate || 'none'}: +${diff.reports.added.length} reports, +${diff.learn.added.length} learn, +${diff.roasts.added.length}/~${diff.roasts.updated.length} roasts, +${diff.briefs.added.length}/~${diff.briefs.updated.length} briefs, +${diff.glossary.added.length} glossary.`
    );
    return;
  }

  // 1. Preflight & Auth Gate
  console.log(`\n==> [1] Preflight (${releaseDate})`);
  cmdPreflight({ date: releaseDate });
  if (doDeploy) {
    const auth = checkCfAuth();
    if (!auth.authenticated) {
      throw new Error('Cloudflare CLI is not authenticated. Run `pnpm exec cf auth login` before `--deploy`.');
    }
  }

  // 2. Assemble & Catalog
  if (!skipAssemble) {
    const releaseDir = path.join(RELEASES_DIR, releaseDate);
    const hasShards =
      fs.existsSync(releaseDir) &&
      fs.readdirSync(releaseDir).some((f) => /^direction-.+\.json$/.test(f));
    if (hasShards) {
      console.log(`\n==> [2] Assembling shards (${releaseDate})`);
      cmdAssemble({ date: releaseDate, 'merge-glossary': Boolean(flags['merge-glossary']) });
    } else {
      console.log(`\n==> [2] No direction-*.json shards in ${path.relative(ROOT, releaseDir)}; skipping assemble.`);
    }
    cmdSyncCatalog({ write: true });
  }

  // 3. Code & Type Gates
  if (!skipTests) runInherited('pnpm', ['test'], { label: '[3a] Unit & API tests (pnpm test)' });
  if (!skipCheck) runInherited('pnpm', ['run', 'check'], { label: '[3b] Astro check' });
  runInherited('pnpm', ['exec', 'tsc', '--noEmit'], { label: '[3c] TypeScript check (tsc --noEmit)' });

  // 4. Local D1/R2 Sync (with idempotent auto-migration)
  console.log(`\n==> [4] Local D1${skipMedia ? '' : '/R2'} sync & auto-migration (${editorialRelPath})`);
  const resolvedEditorialPath = path.join(DATA_DIR, `editorial-${releaseDate}.json`);
  const activeEditorialPath = fs.existsSync(resolvedEditorialPath) ? resolvedEditorialPath : editorialPath;
  cmdSync({
    file: path.relative(ROOT, activeEditorialPath),
    prune: true,
    'skip-media': skipMedia,
  });

  // 5. Build & Contract Verification
  runInherited('pnpm', ['run', 'build'], { label: '[5a] Production Astro build' });
  runInherited('node', ['scripts/editorial-cli.mjs', 'verify', '--built', '--api', '--date', releaseDate], {
    label: '[5b] Full editorial contract verification (verify:all)',
  });

  // 6. Local D1/R2 Smoke Check
  const localCheck = verifyLiveStorage({ editorialPath: activeEditorialPath, useRemote: false, skipMedia });
  printLiveCheck(localCheck);
  if (!localCheck.ok) {
    throw new Error('Local D1/R2 smoke check failed; aborting before production deploy.');
  }

  // 7. Production Sync, Deploy & Live Smoke Check
  let workerVersionId = null;
  let liveStorage = localCheck;
  const diff = computeReleaseDiff({ date: releaseDate });

  if (doDeploy) {
    console.log(`\n==> [7a] Remote D1${skipMedia ? '' : '/R2'} sync & auto-migration`);
    cmdSync({
      file: path.relative(ROOT, activeEditorialPath),
      remote: true,
      prune: true,
      'skip-media': skipMedia,
    });

    const msg = typeof flags.message === 'string' && flags.message.trim()
      ? flags.message.trim()
      : buildDefaultDeployMessage(diff);
    workerVersionId = runCfDeployCapturing(msg);

    liveStorage = verifyLiveStorage({ editorialPath: activeEditorialPath, useRemote: true, skipMedia });
    printLiveCheck(liveStorage);
    if (!liveStorage.ok) {
      throw new Error('Remote post-deploy live storage verification FAILED.');
    }
  }

  // 8. Release Notes
  if (writeNotes) {
    const notesPath = path.join(RELEASES_DIR, releaseDate, 'RELEASE-NOTES.md');
    const md = renderReleaseNotesMarkdown(diff, {
      workerVersionId,
      gitCommit: readGitShortSha(),
      verification: 'PASS (0 errors; verify:all + tsc + checks)',
      liveStorage,
    });
    fs.mkdirSync(path.dirname(notesPath), { recursive: true });
    fs.writeFileSync(notesPath, md, 'utf8');
    console.log(`\nWrote release notes: ${path.relative(ROOT, notesPath)}`);
  }

  console.log(
    `\nRelease ${releaseDate} ${doDeploy ? 'DEPLOYED & VERIFIED' : 'LOCAL REHEARSAL PASSED'}${
      workerVersionId ? ` (Version: ${workerVersionId})` : ''
    }.`
  );
}
