/**
 * Pre-deploy rollback anchor capture, post-deploy live D1/R2 storage parity
 * checker, live HTTP endpoint probes, and `cf deploy` output parser.
 */

import { BRIEFS_DIR, D1_ID, R2_BUCKET, ROASTS_DIR, SITE_ORIGIN, WORKER_NAME } from './config.mjs';
import { loadAllBriefs, loadAllRoasts } from './fs-utils.mjs';
import { extractJsonFromOutput, runCfWithRetry } from './cf-exec.mjs';

export function parseDeployedVersionId(stdout) {
  const m = String(stdout || '').match(/Current Version ID:\s*([0-9a-f-]{8,})/i);
  return m ? m[1].trim() : null;
}

export function parseActiveWorkerVersionId(stdout) {
  const parsed = extractJsonFromOutput(stdout);
  const first = Array.isArray(parsed?.deployments) ? parsed.deployments[0] : null;
  const versionId = first?.versions?.[0]?.version_id;
  return typeof versionId === 'string' && versionId.trim() ? versionId.trim() : null;
}

export function parseD1Bookmark(stdout) {
  const parsed = extractJsonFromOutput(stdout);
  const bookmark = parsed?.bookmark || parsed?.result?.bookmark;
  return typeof bookmark === 'string' && bookmark.trim() ? bookmark.trim() : null;
}

export function captureRollbackAnchor({ workerName = WORKER_NAME, d1Id = D1_ID } = {}) {
  const capturedAtUtc = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const warnings = [];
  let previousWorkerVersionId = null;
  let d1Bookmark = null;

  try {
    const deployOut = runCfWithRetry(
      ['workers', 'deployments', 'list', '--script-name', workerName, '--per-page', '1'],
      { label: 'Capture active Worker version' }
    );
    previousWorkerVersionId = parseActiveWorkerVersionId(deployOut);
    if (!previousWorkerVersionId) {
      warnings.push(`Could not parse active Worker Version ID for '${workerName}'.`);
    }
  } catch (err) {
    warnings.push(`Failed to query active Worker deployment: ${err?.message || err}`);
  }

  try {
    const bmOut = runCfWithRetry(
      ['d1', 'time-travel', 'get-bookmark', d1Id],
      { label: 'Capture D1 Time Travel bookmark' }
    );
    d1Bookmark = parseD1Bookmark(bmOut);
    if (!d1Bookmark) {
      warnings.push(`Could not parse D1 Time Travel bookmark for '${d1Id}'.`);
    }
  } catch (err) {
    warnings.push(`Failed to capture D1 Time Travel bookmark: ${err?.message || err}`);
  }

  return {
    workerName,
    d1Id,
    previousWorkerVersionId,
    d1Bookmark,
    capturedAtUtc,
    warnings,
  };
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

export function verifyLiveStorage({
  roastsDir = ROASTS_DIR,
  briefsDir = BRIEFS_DIR,
  useRemote = false,
  skipMedia = false,
} = {}) {
  const target = useRemote ? 'remote' : 'local';
  const targetArgs = useRemote ? [] : ['--local'];
  const roasts = loadAllRoasts(roastsDir);
  const briefs = loadAllBriefs(briefsDir);
  const expectedRoasts = roasts.length;
  const expectedBriefs = briefs.length;
  const expectedKeys = roasts.map((r) => r.mediaR2Key).filter(Boolean).sort();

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

export async function verifyLiveHttpEndpoints({
  siteOrigin = SITE_ORIGIN,
  diff,
  roasts = [],
  briefs = [],
  fetchImpl = globalThis.fetch,
  timeoutMs = 15000,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch implementation is required for verifyLiveHttpEndpoints');
  }

  const origin = String(siteOrigin || SITE_ORIGIN).replace(/\/$/, '');
  const probes = [];

  probes.push({
    path: '/api/health',
    check: async (res) => {
      if (res.status !== 200) return `expected HTTP 200, got ${res.status}`;
      const json = await res.json();
      if (!json || json.ok !== true || json.service !== 'blocking-net') {
        return `unexpected health payload: ${JSON.stringify(json)}`;
      }
      return null;
    },
  });

  probes.push({
    path: '/llms.txt',
    check: async (res) => {
      if (res.status !== 200) return `expected HTTP 200, got ${res.status}`;
      const text = await res.text();
      if (diff?.totals) {
        const expectedChecks = [
          `Deep Dive Reports (${diff.totals.reports} Monographs)`,
          `Learn Hub (${diff.totals.learn} Guided Lessons)`,
          `Glossary (${diff.totals.glossary} Terms)`,
        ];
        for (const needle of expectedChecks) {
          if (!text.includes(needle)) return `llms.txt missing '${needle}'`;
        }
      }
      return null;
    },
  });

  probes.push({
    path: '/sitemap.xml',
    check: async (res) => {
      if (res.status !== 200) return `expected HTTP 200, got ${res.status}`;
      const text = await res.text();
      if (!text.includes('<urlset')) return 'sitemap.xml missing <urlset';
      return null;
    },
  });

  probes.push({
    path: '/about/',
    check: async (res) => {
      if (res.status !== 200) return `expected HTTP 200, got ${res.status}`;
      const text = await res.text();
      if (!text.includes('id="scoring-verdicts"')) {
        return '/about/ missing Methodology Handbook #scoring-verdicts anchor';
      }
      return null;
    },
  });

  const expect200 = (p) => ({
    path: p,
    check: async (res) => (res.status === 200 ? null : `expected HTTP 200, got ${res.status}`),
  });

  const seenPaths = new Set(['/api/health', '/llms.txt', '/sitemap.xml', '/about/']);
  const push200 = (p) => {
    if (seenPaths.has(p)) return;
    seenPaths.add(p);
    probes.push(expect200(p));
  };

  for (const r of [...(diff?.reports?.added || []), ...(diff?.reports?.updated || [])]) {
    push200(`/reports/${r.slug}/`);
    push200(`/reports/${r.slug}.md`);
  }

  for (const l of [...(diff?.learn?.added || []), ...(diff?.learn?.updated || [])]) {
    push200(`/learn/${l.slug}/`);
    push200(`/learn/${l.slug}.md`);
  }

  const roastsBySlug = new Map(roasts.map((r) => [r.slug, r]));
  const changedRoasts = [...(diff?.roasts?.added || []), ...(diff?.roasts?.updated || [])];
  const roastTargets = (changedRoasts.length
    ? changedRoasts.slice(0, 4).map((r) => roastsBySlug.get(r.slug) || r)
    : roasts.slice(0, 4));
  for (const r of roastTargets) {
    if (!r?.slug) continue;
    push200(`/signals/${r.slug}`);
    if (r.mediaR2Key && !seenPaths.has(`/api/media/${r.mediaR2Key}`)) {
      seenPaths.add(`/api/media/${r.mediaR2Key}`);
      probes.push({
        path: `/api/media/${r.mediaR2Key}`,
        check: async (res) => {
          if (res.status !== 200) return `expected HTTP 200, got ${res.status}`;
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!/^image\/(jpeg|png|webp)\b/.test(ct)) {
            return `expected raster image content-type, got '${ct || 'none'}' (possible SVG fallback)`;
          }
          return null;
        },
      });
    }
  }

  const changedBriefs = [...(diff?.briefs?.added || []), ...(diff?.briefs?.updated || [])];
  const briefTargets = changedBriefs.length ? changedBriefs.slice(0, 4) : briefs.slice(0, 4);
  for (const b of briefTargets) {
    if (!b?.slug) continue;
    push200(`/briefs/${b.slug}`);
  }

  const failures = [];
  let passed = 0;

  for (const probe of probes) {
    const url = `${origin}${probe.path}`;
    let status = 0;
    try {
      const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: { 'User-Agent': 'blocking-release-probe/1.0' },
        ...(signal ? { signal } : {}),
      });
      status = res.status;
      const reason = await probe.check(res);
      if (reason) failures.push({ path: probe.path, status, reason });
      else passed++;
    } catch (err) {
      failures.push({
        path: probe.path,
        status,
        reason: err?.message || String(err),
      });
    }
  }

  return {
    ok: failures.length === 0,
    origin,
    checked: probes.length,
    passed,
    failures,
  };
}
