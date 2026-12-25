/**
 * Post-deploy live D1 & R2 storage parity checker and `cf deploy` output parser.
 */

import fs from 'node:fs';
import { D1_ID, R2_BUCKET } from './config.mjs';
import { extractJsonFromOutput, runCfWithRetry } from './cf-exec.mjs';

export function parseDeployedVersionId(stdout) {
  const m = String(stdout || '').match(/Current Version ID:\s*([0-9a-f-]{8,})/i);
  return m ? m[1].trim() : null;
}

function listAllR2Cartoons(targetArgs) {
  const allKeys = new Set();
  let startAfter = null;

  for (let page = 0; page < 20; page++) {
    const args = [
      'r2', 'objects', 'list',
      '--bucket-name', R2_BUCKET,
      '--prefix', 'cartoons/',
      '--per-page', '100',
      ...targetArgs,
    ];
    if (startAfter) args.push('--start-after', startAfter);
    const out = runCfWithRetry(args, { label: `R2 smoke list (page ${page + 1})` });
    const parsed = extractJsonFromOutput(out);
    const batch = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.objects)
        ? parsed.objects
        : Array.isArray(parsed?.result)
          ? parsed.result
          : null;
    if (!batch) {
      throw new Error('Unable to parse R2 object listing JSON during live storage verification.');
    }
    if (!batch.length) break;
    let added = 0;
    for (const item of batch) {
      const key = item?.key || item?.name;
      if (key && !allKeys.has(key)) {
        allKeys.add(key);
        added++;
      }
    }
    if (batch.length < 100 || added === 0) break;
    startAfter = batch[batch.length - 1]?.key || batch[batch.length - 1]?.name || null;
    if (!startAfter) break;
  }

  return [...allKeys].sort();
}

export function verifyLiveStorage({ editorialPath, useRemote = false, skipMedia = false }) {
  const target = useRemote ? 'remote' : 'local';
  const targetArgs = useRemote ? [] : ['--local'];
  const editorial = JSON.parse(fs.readFileSync(editorialPath, 'utf8'));
  const expectedRoasts = (editorial.roastSignals || []).length;
  const expectedBriefs = (editorial.researchBriefs || []).length;
  const expectedKeys = (editorial.roastSignals || [])
    .map((r) => r.mediaR2Key)
    .filter(Boolean)
    .sort();

  const batch = [
    { sql: 'SELECT COUNT(*) AS roasts FROM roast_signals;' },
    { sql: "SELECT COUNT(*) AS max_block_briefs FROM research_briefs WHERE author_user_id = 'max-block';" },
    { sql: "SELECT COUNT(*) AS roasts_with_caption FROM roast_signals WHERE caption IS NOT NULL AND TRIM(caption) != '';" },
    { sql: "SELECT COUNT(*) AS roasts_with_sources FROM roast_signals WHERE source_x_urls IS NOT NULL AND TRIM(source_x_urls) != '' AND TRIM(source_x_urls) != '[]';" },
  ];

  const out = runCfWithRetry(
    ['d1', 'raw', D1_ID, ...targetArgs, '--batch', JSON.stringify(batch)],
    { label: `D1 smoke check (${target})` }
  );
  const parsed = extractJsonFromOutput(out);
  if (!Array.isArray(parsed) || parsed.length < 4) {
    throw new Error(`Unable to parse D1 smoke-check JSON response (${target}).`);
  }

  const d1 = {
    roasts: Number(parsed[0]?.results?.rows?.[0]?.[0] ?? -1),
    maxBlockBriefs: Number(parsed[1]?.results?.rows?.[0]?.[0] ?? -1),
    roastsWithCaption: Number(parsed[2]?.results?.rows?.[0]?.[0] ?? -1),
    roastsWithSources: Number(parsed[3]?.results?.rows?.[0]?.[0] ?? -1),
  };

  const mismatches = [];
  if (d1.roasts !== expectedRoasts) {
    mismatches.push(`D1 roast_signals count mismatch (${target}): got ${d1.roasts}, expected ${expectedRoasts}`);
  }
  if (d1.maxBlockBriefs !== expectedBriefs) {
    mismatches.push(`D1 max-block research_briefs count mismatch (${target}): got ${d1.maxBlockBriefs}, expected ${expectedBriefs}`);
  }
  if (d1.roastsWithCaption !== expectedRoasts) {
    mismatches.push(`D1 roasts missing caption (${target}): ${d1.roastsWithCaption}/${expectedRoasts}`);
  }

  let r2 = null;
  if (!skipMedia) {
    const remoteKeys = listAllR2Cartoons(targetArgs);
    const remoteSet = new Set(remoteKeys);
    const expectedSet = new Set(expectedKeys);
    const missingKeys = expectedKeys.filter((k) => !remoteSet.has(k));
    const orphanKeys = remoteKeys.filter((k) => !expectedSet.has(k));
    if (missingKeys.length) {
      mismatches.push(`R2 missing cartoon object(s) (${target}): ${missingKeys.join(', ')}`);
    }
    if (orphanKeys.length) {
      mismatches.push(`R2 orphan cartoon object(s) (${target}): ${orphanKeys.join(', ')}`);
    }
    r2 = { total: remoteKeys.length, missingKeys, orphanKeys };
  }

  return {
    ok: mismatches.length === 0,
    target,
    expected: { roasts: expectedRoasts, briefs: expectedBriefs, mediaKeys: expectedKeys.length },
    d1,
    r2,
    mismatches,
  };
}
