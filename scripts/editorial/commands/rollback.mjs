/**
 * Safe rollback helper (`editorial:rollback`): automatically reads the latest
 * entry from root `RELEASES.md` when called with zero arguments (dry-run by default).
 */

import fs from 'node:fs';
import { D1_ID, RELEASE_LEDGER_PATH, SITE_ORIGIN, WORKER_NAME } from '../lib/config.mjs';
import { checkCfAuth, runCfWithRetry } from '../lib/cf-exec.mjs';
import { parseRollbackAnchorsFromLedger } from '../lib/release-notes.mjs';

function printHelp() {
  console.log(`BLOCKING Rollback CLI (safe dry-run by default)

Usage:
  pnpm run editorial:rollback -- [options]

Options:
  --tag <release-tag>           Read anchors for a specific release entry in RELEASES.md (default: latest)
  --version <uuid>              Explicit target Worker Version ID to roll traffic back to
  --d1-bookmark <bookmark>      Target D1 Time Travel bookmark (used only with --restore-d1)
  --d1-timestamp <iso>          Target ISO 8601 D1 timestamp (used only with --restore-d1)
  --restore-d1                  Also execute D1 Time Travel restore (destructive; requires --force)
  --bypass-deployment-checks    Pass --bypass-deployment-checks to cf workers deployments create
  --skip-http-check             Skip post-rollback /api/health probe
  --force                       Actually execute rollback (default is dry-run preview)
  --help, -h                    Show this help

Examples:
  pnpm run editorial:rollback                                     # Preview latest rollback from RELEASES.md
  pnpm run editorial:rollback -- --tag release/2027-01-01         # Preview specific release rollback
  pnpm run editorial:rollback -- --version <uuid> --force         # Execute Worker rollback`);
}

export async function cmdRollback(flags = {}) {
  if (flags.help || flags.h) {
    printHelp();
    return;
  }

  let releaseTag = typeof flags.tag === 'string' && flags.tag.trim() ? flags.tag.trim() : null;
  let versionId = typeof flags.version === 'string' && flags.version.trim() ? flags.version.trim() : null;
  let d1Bookmark = typeof flags['d1-bookmark'] === 'string' && flags['d1-bookmark'].trim()
    ? flags['d1-bookmark'].trim()
    : null;
  const d1Timestamp = typeof flags['d1-timestamp'] === 'string' && flags['d1-timestamp'].trim()
    ? flags['d1-timestamp'].trim()
    : null;

  const ledgerPath = flags.ledgerPath || RELEASE_LEDGER_PATH;
  if ((!versionId || (!d1Bookmark && !d1Timestamp)) && fs.existsSync(ledgerPath)) {
    const anchors = parseRollbackAnchorsFromLedger(fs.readFileSync(ledgerPath, 'utf8'), releaseTag);
    if (!releaseTag) releaseTag = anchors.releaseTag;
    if (!versionId) versionId = anchors.previousWorkerVersionId;
    if (!d1Bookmark && !d1Timestamp) d1Bookmark = anchors.d1Bookmark;
  }

  const restoreD1 = Boolean(flags['restore-d1']);
  if (!versionId && !restoreD1) {
    throw new Error('No rollback Worker Version ID found in RELEASES.md (pass --version <uuid> or --tag <release-tag>).');
  }
  if (restoreD1 && !d1Bookmark && !d1Timestamp) {
    throw new Error('--restore-d1 requires --d1-bookmark <bookmark>, --d1-timestamp <iso>, or a RELEASES.md entry containing one.');
  }

  const bypassChecks = Boolean(flags['bypass-deployment-checks']);
  const execute = Boolean(flags.force);
  const skipHttpCheck = Boolean(flags['skip-http-check']);

  const planned = [];
  if (versionId) {
    const versionsJson = JSON.stringify([{ version_id: versionId, percentage: 100 }]);
    const cfArgs = [
      'workers', 'deployments', 'create',
      '--script-name', WORKER_NAME,
      '--strategy', 'percentage',
      '--versions', versionsJson,
      ...(bypassChecks ? ['--bypass-deployment-checks'] : []),
    ];
    planned.push({ kind: 'worker', cfArgs });
  }
  if (restoreD1) {
    const d1Args = [
      'd1', 'time-travel', 'restore', D1_ID,
      ...(d1Bookmark ? ['--bookmark', d1Bookmark] : ['--timestamp', d1Timestamp]),
      '--force',
    ];
    planned.push({ kind: 'd1', cfArgs: d1Args });
  }

  if (!execute) {
    console.log(
      `=== [DRY-RUN] BLOCKING Rollback Plan${releaseTag ? ` (from ${releaseTag})` : ''} (pass --force to execute) ===`
    );
    for (const step of planned) {
      console.log(`  pnpm exec cf ${step.cfArgs.join(' ')}`);
    }
    if (!restoreD1 && (d1Bookmark || d1Timestamp)) {
      console.log(
        `  (Note: D1 restore NOT included. Add --restore-d1 to also restore D1 to ${d1Bookmark || d1Timestamp}.)`
      );
    }
    return;
  }

  const auth = checkCfAuth();
  if (!auth.authenticated) {
    throw new Error('Cloudflare CLI is not authenticated. Run `pnpm exec cf auth login` before rollback.');
  }

  for (const step of planned) {
    console.log(`\n==> Executing ${step.kind} rollback...`);
    runCfWithRetry(step.cfArgs, { label: `Rollback ${step.kind}` });
  }

  if (!skipHttpCheck) {
    const url = `${SITE_ORIGIN}/api/health`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'blocking-rollback-probe/1.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (res.status !== 200) {
      throw new Error(`Post-rollback health probe failed: HTTP ${res.status} on ${url}`);
    }
    const json = await res.json();
    if (!json?.ok) {
      throw new Error(`Post-rollback health probe returned non-ok payload: ${JSON.stringify(json)}`);
    }
    console.log(`Post-rollback health check PASS: ${url} (HTTP 200, ok: true)`);
  }

  console.log('\nRollback complete.');
}
