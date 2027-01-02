/**
 * Zero-date-batch release orchestrator (`editorial:release`) and Git-diff
 * Release Notes ledger updater (`editorial:notes`).
 * Single Source of Truth: `src/content/{reports,learn,roasts,briefs,glossary}`.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { BRIEFS_DIR, RELEASE_LEDGER_PATH, ROASTS_DIR, ROOT } from '../lib/config.mjs';
import { loadAllBriefs, loadAllRoasts } from '../lib/fs-utils.mjs';
import { checkCfAuth } from '../lib/cf-exec.mjs';
import {
  computeNextReleaseTag,
  computeReleaseDiff,
  listReleaseTags,
  prependReleaseEntryToLedger,
  renderReleaseEntryMarkdown,
} from '../lib/release-notes.mjs';
import {
  captureRollbackAnchor,
  parseDeployedVersionId,
  verifyLiveHttpEndpoints,
  verifyLiveStorage,
} from '../lib/release-checks.mjs';
import { cmdPreflight } from './preflight.mjs';
import { cmdSyncCatalog } from './catalog.mjs';
import { cmdSync } from './sync.mjs';

export function getGitTreeStatus() {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const statusOut = execFileSync('git', ['status', '--porcelain'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const dirtyFiles = statusOut
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return {
      clean: dirtyFiles.length === 0,
      dirtyFiles,
      shortSha: sha || null,
    };
  } catch {
    return { clean: true, dirtyFiles: [], shortSha: null };
  }
}

export function assertCleanGitTreeForDeploy({ allowDirty = false, releaseTag = 'release/YYYY-MM-DD' } = {}) {
  const status = getGitTreeStatus();
  if (status.clean || allowDirty) return status;
  const preview = status.dirtyFiles.slice(0, 8).join('\n  ');
  const more = status.dirtyFiles.length > 8 ? `\n  ... (+${status.dirtyFiles.length - 8} more)` : '';
  throw new Error(
    `Refusing --deploy from a dirty Git working tree (${status.dirtyFiles.length} uncommitted change(s)):\n  ${preview}${more}\n\n` +
      `Clean release sequence (never amend a commit referenced by RELEASES.md):\n` +
      `  1. git add ... && git commit -m "feat/content: ..."\n` +
      `  2. pnpm run editorial:release -- --deploy\n` +
      `  3. git add RELEASES.md && git commit -m "docs(release): record ${releaseTag}" && git tag -a ${releaseTag} -m "BLOCKING ${releaseTag}"\n` +
      `(Pass --allow-dirty only for emergency hotfixes.)`
  );
}

function readGitShortSha() {
  const status = getGitTreeStatus();
  if (!status.shortSha) return null;
  const nonLedgerDirty = status.dirtyFiles.filter((l) => !l.endsWith(' RELEASES.md'));
  return nonLedgerDirty.length > 0 ? `${status.shortSha}+dirty` : status.shortSha;
}

function runInherited(cmd, args, { env = process.env, label } = {}) {
  console.log(`\n==> ${label || `${cmd} ${args.join(' ')}`}`);
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env });
  if (res.status !== 0) {
    throw new Error(`${label || cmd} failed with exit code ${res.status ?? 'unknown'}`);
  }
}

function runCfDeployCapturing(message, { force = false } = {}) {
  console.log('\n==> Deploying Worker to Cloudflare (blocking.net)');
  const args = ['exec', 'cf', 'deploy', ...(force ? ['--force'] : []), '--message', message];
  const res = spawnSync('pnpm', args, {
    cwd: ROOT,
    env: { ...process.env, CI: 'true' },
    encoding: 'utf8',
  });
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
  if (result.ok) console.log('Storage parity: PASS');
  else {
    console.error('Storage parity: FAIL');
    for (const m of result.mismatches) console.error(` - ${m}`);
  }
}

function printHttpCheck(result) {
  console.log(`\n=== Live HTTP Check (${result.origin}) ===`);
  console.log(`Probes: ${result.passed}/${result.checked} passed`);
  if (result.ok) console.log('HTTP smoke check: PASS');
  else {
    console.error('HTTP smoke check: FAIL');
    for (const f of result.failures) {
      console.error(` - ${f.path} [${f.status || 'ERR'}]: ${f.reason}`);
    }
  }
}

function printReleaseHelp() {
  console.log(`BLOCKING Zero-Date Release Orchestrator & Ledger

Usage:
  pnpm run editorial:release -- [options]
  pnpm run editorial:notes -- [--since <git-ref>] [--tag <release-tag>] [--write] [--json]

Release Flags:
  --dry-run             Preview full pipeline plan & Git diff (zero writes/deploys)
  --deploy              Two-phase remote sync (additive -> deploy -> prune), live probes & RELEASES.md
  --since <git-ref>     Override baseline Git ref (defaults to latest release/* tag)
  --tag <release-tag>   Override release tag (defaults to release/YYYY-MM-DD[.N])
  --allow-dirty         Allow --deploy with uncommitted changes (emergency override)
  --force               Pass --force to cf deploy (replace active traffic split / conflict)
  --force-upload        Bypass incremental MD5/ETag R2 diff and re-upload all cartoons
  --skip-prune          Skip post-deploy remote pruning
  --skip-http-check     Skip live production HTTP endpoint probes
  --notes               Prepend entry to RELEASES.md after local rehearsal
  --skip-media          Skip R2 cartoon uploads / R2 checks during sync & smoke checks
  --skip-tests          Skip pnpm test
  --skip-check          Skip pnpm run check
  --check-live          Only run D1/R2 parity check (--remote also probes live HTTP)
  --remote              Target production D1/R2 with --check-live
  --message "<text>"    Custom cf deploy version message
  --json                Emit JSON for --check-live or notes
  --help, -h            Show this help

Examples:
  pnpm run editorial:release                      # Local rehearsal (zero arguments)
  pnpm run editorial:release -- --dry-run --deploy
  pnpm run editorial:release -- --deploy          # Production ship + RELEASES.md
  pnpm run editorial:release -- --check-live --remote`);
}

function buildDefaultDeployMessage(diff, releaseTag) {
  const parts = [];
  if (diff.reports.added.length) parts.push(`+${diff.reports.added.length} report`);
  if (diff.learn.added.length) parts.push(`+${diff.learn.added.length} learn`);
  if (diff.roasts.added.length) parts.push(`+${diff.roasts.added.length} roast`);
  if (diff.briefs.added.length) parts.push(`+${diff.briefs.added.length} brief`);
  if (diff.glossary.added.length) parts.push(`+${diff.glossary.added.length} glossary`);
  if (diff.platformFiles.length) parts.push(`${diff.platformFiles.length} platform file(s)`);
  const summary = parts.length ? parts.join(', ') : diff.releaseKind;
  return `${releaseTag}: ${summary}`;
}

export function cmdReleaseNotes(flags = {}) {
  if (flags.help || flags.h) {
    printReleaseHelp();
    return;
  }
  const sinceRef = typeof flags.since === 'string' ? flags.since : undefined;
  const releaseTag = typeof flags.tag === 'string' ? flags.tag : computeNextReleaseTag(listReleaseTags());
  const diff = computeReleaseDiff({ sinceRef });

  if (flags.json) {
    console.log(JSON.stringify({ releaseTag, ...diff }, null, 2));
    return;
  }

  const md = renderReleaseEntryMarkdown(diff, {
    releaseTag,
    gitCommit: readGitShortSha(),
  });

  if (flags.write) {
    prependReleaseEntryToLedger(RELEASE_LEDGER_PATH, md);
    console.log(`Updated RELEASES.md with ${releaseTag}`);
  } else {
    process.stdout.write(md);
  }
}

export async function cmdRelease(flags = {}) {
  if (flags.help || flags.h) {
    printReleaseHelp();
    return;
  }

  const sinceRef = typeof flags.since === 'string' ? flags.since : undefined;
  const releaseTag = typeof flags.tag === 'string' ? flags.tag : computeNextReleaseTag(listReleaseTags());

  if (flags['check-live']) {
    const useRemote = Boolean(flags.remote);
    const skipHttpCheck = Boolean(flags['skip-http-check']);
    const storage = verifyLiveStorage({ useRemote, skipMedia: Boolean(flags['skip-media']) });
    let http = null;
    if (useRemote && !skipHttpCheck) {
      const diff = computeReleaseDiff({ sinceRef });
      const roasts = loadAllRoasts(ROASTS_DIR);
      const briefs = loadAllBriefs(BRIEFS_DIR);
      http = await verifyLiveHttpEndpoints({ diff, roasts, briefs });
    }
    const ok = storage.ok && (http ? http.ok : true);
    if (flags.json) console.log(JSON.stringify({ ok, storage, http }, null, 2));
    else {
      printLiveCheck(storage);
      if (http) printHttpCheck(http);
    }
    if (!ok) process.exit(1);
    return;
  }

  const doDeploy = Boolean(flags.deploy);
  const writeNotes = Boolean(flags.notes || flags['write-notes'] || doDeploy);
  const skipMedia = Boolean(flags['skip-media']);
  const skipTests = Boolean(flags['skip-tests']);
  const skipCheck = Boolean(flags['skip-check']);
  const skipPrune = Boolean(flags['skip-prune']);
  const skipHttpCheck = Boolean(flags['skip-http-check']);
  const forceUpload = Boolean(flags['force-upload']);
  const dryRun = Boolean(flags['dry-run']);
  const diff = computeReleaseDiff({ sinceRef });

  if (dryRun) {
    const tree = getGitTreeStatus();
    const treeLabel = tree.clean
      ? `clean (${tree.shortSha || 'no-sha'})`
      : `DIRTY (${tree.dirtyFiles.length} change(s)) — commit before --deploy`;
    const steps = [
      `1. Preflight check${doDeploy ? ` + Git clean-tree gate [${treeLabel}] + verify cf auth` : ''}`,
      '2. Sync src/data/catalog.ts from src/content/{reports,learn}/',
      `3. Quality gates: ${skipTests ? 'tests skipped' : 'pnpm test'}, ${skipCheck ? 'astro check skipped' : 'pnpm run check'}, tsc --noEmit`,
      `4. Local D1${skipMedia ? '' : '/R2 (incremental MD5/ETag)'} sync + auto-migration + prune`,
      '5. Astro build + editorial:verify:all',
      `6. Local D1${skipMedia ? '' : '/R2'} smoke check`,
      ...(doDeploy
        ? [
            '7a. Capture rollback anchor (active Worker Version ID + D1 Time Travel bookmark)',
            `7b. Remote additive D1${skipMedia ? '' : '/R2 (incremental MD5/ETag)'} sync (no prune yet)`,
            `7c. Cloudflare Workers deploy (cf deploy${flags.force ? ' --force' : ''})`,
            skipPrune ? '7d. Remote post-deploy prune (skipped)' : `7d. Remote post-deploy prune-only (${skipMedia ? 'D1' : 'D1/R2'})`,
            `7e. Remote D1${skipMedia ? '' : '/R2'} parity check${skipHttpCheck ? '' : ' + live HTTP probes'}`,
          ]
        : ['7. Production deploy skipped (pass --deploy to ship live)']),
      writeNotes ? `8. Prepend ${releaseTag} to RELEASES.md` : '8. RELEASES.md update skipped (pass --notes to write)',
    ];
    console.log(`=== [DRY-RUN] BLOCKING Release Plan (${releaseTag}, kind=${diff.releaseKind}, base=${diff.baseRef || 'none'}) ===`);
    for (const s of steps) console.log(`  ${s}`);
    console.log(
      `\nTotals: ${diff.totals.reports} reports, ${diff.totals.learn} learn, ${diff.totals.roasts} roasts, ${diff.totals.briefs} briefs, ${diff.totals.glossary} glossary.`
    );
    return;
  }

  // 1. Preflight, Clean-Tree & Auth Gates
  console.log(`\n==> [1] Preflight (${releaseTag}, kind=${diff.releaseKind})`);
  if (doDeploy) {
    assertCleanGitTreeForDeploy({ allowDirty: Boolean(flags['allow-dirty']), releaseTag });
  }
  cmdPreflight();
  if (doDeploy) {
    const auth = checkCfAuth();
    if (!auth.authenticated) {
      throw new Error('Cloudflare CLI is not authenticated. Run `pnpm exec cf auth login` before `--deploy`.');
    }
  }

  // 2. Sync catalog directly from MDX Single Source of Truth
  console.log('\n==> [2] Syncing catalog.ts');
  cmdSyncCatalog({ write: true });

  // 3. Code & Type Gates
  if (!skipTests) runInherited('pnpm', ['test'], { label: '[3a] Unit & API tests (pnpm test)' });
  if (!skipCheck) runInherited('pnpm', ['run', 'check'], { label: '[3b] Astro check' });
  runInherited('pnpm', ['exec', 'tsc', '--noEmit'], { label: '[3c] TypeScript check (tsc --noEmit)' });

  // 4. Local D1/R2 Sync (incremental MD5/ETag)
  console.log(`\n==> [4] Local D1${skipMedia ? '' : '/R2'} sync & auto-migration`);
  cmdSync({ prune: true, 'skip-media': skipMedia, 'force-upload': forceUpload });

  // 5. Build & Contract Verification
  runInherited('pnpm', ['run', 'build'], { label: '[5a] Production Astro build' });
  runInherited('node', ['scripts/editorial-cli.mjs', 'verify', '--built', '--api'], {
    label: '[5b] Full editorial contract verification (verify:all)',
  });

  // 6. Local D1/R2 Smoke Check
  const localCheck = verifyLiveStorage({ useRemote: false, skipMedia });
  printLiveCheck(localCheck);
  if (!localCheck.ok) {
    throw new Error('Local D1/R2 smoke check failed; aborting before production deploy.');
  }

  // 7. Two-Phase Production Rollout
  let workerVersionId = null;
  let rollbackAnchor = null;
  let liveStorage = localCheck;
  let liveHttp = null;

  if (doDeploy) {
    console.log('\n==> [7a] Capturing rollback anchor (active Worker version & D1 bookmark)');
    rollbackAnchor = captureRollbackAnchor();
    console.log(
      `Rollback anchor: prevWorker=${rollbackAnchor.previousWorkerVersionId || 'unknown'} | d1Bookmark=${rollbackAnchor.d1Bookmark || 'unavailable'}`
    );
    for (const w of rollbackAnchor.warnings) console.warn(`WARN: ${w}`);

    console.log(`\n==> [7b] Remote additive D1${skipMedia ? '' : '/R2'} sync (no prune before deploy)`);
    cmdSync({ remote: true, prune: false, 'skip-media': skipMedia, 'force-upload': forceUpload });

    const msg = typeof flags.message === 'string' && flags.message.trim()
      ? flags.message.trim()
      : buildDefaultDeployMessage(diff, releaseTag);
    workerVersionId = runCfDeployCapturing(msg, { force: Boolean(flags.force) });

    if (!skipPrune) {
      console.log(`\n==> [7d] Remote post-deploy prune-only (${skipMedia ? 'D1' : 'D1/R2'})`);
      cmdSync({ remote: true, 'prune-only': true, 'skip-media': skipMedia });
    }

    liveStorage = verifyLiveStorage({ useRemote: true, skipMedia });
    printLiveCheck(liveStorage);
    if (!liveStorage.ok) throw new Error('Remote post-deploy live storage verification FAILED.');

    if (!skipHttpCheck) {
      const roasts = loadAllRoasts(ROASTS_DIR);
      const briefs = loadAllBriefs(BRIEFS_DIR);
      liveHttp = await verifyLiveHttpEndpoints({ diff, roasts, briefs });
      printHttpCheck(liveHttp);
      if (!liveHttp.ok) throw new Error('Remote post-deploy live HTTP verification FAILED.');
    }
  }

  // 8. Prepend Entry to RELEASES.md
  if (writeNotes) {
    const entry = renderReleaseEntryMarkdown(diff, {
      releaseTag,
      workerVersionId,
      gitCommit: readGitShortSha(),
      verification: 'PASS (0 errors; verify:all + tsc + checks)',
      liveStorage,
      liveHttp,
      rollbackAnchor,
    });
    prependReleaseEntryToLedger(RELEASE_LEDGER_PATH, entry);
    console.log(`\nUpdated RELEASES.md with ${releaseTag}`);
  }

  console.log(
    `\nRelease ${releaseTag} ${doDeploy ? 'DEPLOYED & VERIFIED' : 'LOCAL REHEARSAL PASSED'}${
      workerVersionId ? ` (Version: ${workerVersionId})` : ''
    }.`
  );
  if (doDeploy) {
    console.log('\nFinalize release ledger with a separate commit + tag (do NOT use --amend):');
    console.log(
      `  git add RELEASES.md && git commit -m "docs(release): record ${releaseTag}" && git tag -a ${releaseTag} -m "BLOCKING ${releaseTag}" && git push && git push --tags`
    );
  }
}
