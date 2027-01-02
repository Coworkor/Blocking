import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BRIEFS_DIR,
  CARTOONS_DIR,
  D1_ID,
  R2_BUCKET,
  ROASTS_DIR,
  ROOT,
  SCHEMA_SQL_PATH,
} from '../lib/config.mjs';
import { loadAllBriefs, loadAllRoasts } from '../lib/fs-utils.mjs';
import { extractJsonFromOutput, runCfWithRetry } from '../lib/cf-exec.mjs';
import { ensureD1SchemaUpToDate } from '../lib/d1-migrate.mjs';

export function computeFileMd5(filePath) {
  return crypto.createHash('md5').update(fs.readFileSync(filePath)).digest('hex');
}

export function normalizeEtag(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().replace(/^"+|"+$/g, '').toLowerCase();
}

export function selectChangedR2Uploads(filesToUpload, existingObjects, { forceUpload = false } = {}) {
  if (forceUpload || !Array.isArray(existingObjects)) {
    return { toUpload: [...filesToUpload], skipped: [] };
  }
  const etagByKey = new Map();
  for (const obj of existingObjects) {
    const key = obj?.key || obj?.name;
    if (key) etagByKey.set(key, normalizeEtag(obj.etag));
  }
  const toUpload = [];
  const skipped = [];
  for (const item of filesToUpload) {
    const remoteEtag = etagByKey.get(item.key);
    if (remoteEtag && computeFileMd5(item.fullPath) === remoteEtag) {
      skipped.push(item);
    } else {
      toUpload.push(item);
    }
  }
  return { toUpload, skipped };
}

function encodePromptWithCaption(r) {
  const cap = typeof r.caption === 'string' ? r.caption.trim() : '';
  const raw = r.cartoonPrompt;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return JSON.stringify(cap ? { ...raw, caption: cap } : raw);
  }
  const str = String(raw ?? '');
  if (!cap) return str;
  if (str.trim().startsWith('{')) {
    try {
      return JSON.stringify({ ...JSON.parse(str), caption: cap });
    } catch {
      // fall through
    }
  }
  return JSON.stringify({ prompt: str, caption: cap });
}

export function buildD1BatchStatements(roasts, briefs) {
  return [
    ...roasts.map((r) => ({
      sql: `INSERT INTO roast_signals (id, slug, title, kicker, roast_body, verdict_stamp, x_heat_score, caption, cartoon_prompt, media_r2_key, media_type, source_x_urls, status, origin, published_at)
            VALUES (?, ?, ?, ?, ?, ?, CAST(? AS INTEGER), NULLIF(?, ''), ?, NULLIF(?, ''), ?, ?, ?, 'editorial', ?)
            ON CONFLICT(slug) DO UPDATE SET
              title = excluded.title,
              kicker = excluded.kicker,
              roast_body = excluded.roast_body,
              verdict_stamp = excluded.verdict_stamp,
              x_heat_score = excluded.x_heat_score,
              caption = excluded.caption,
              cartoon_prompt = excluded.cartoon_prompt,
              media_r2_key = excluded.media_r2_key,
              media_type = excluded.media_type,
              source_x_urls = excluded.source_x_urls,
              status = excluded.status,
              origin = 'editorial',
              published_at = excluded.published_at`,
      params: [
        r.id,
        r.slug,
        r.title,
        r.kicker,
        r.roastBody,
        r.verdictStamp,
        r.xHeatScore,
        typeof r.caption === 'string' ? r.caption.trim() : '',
        encodePromptWithCaption(r),
        r.mediaR2Key ?? '',
        r.mediaType ?? 'image/jpeg',
        JSON.stringify(r.sourceXUrls ?? []),
        r.status ?? 'published',
        r.publishedAt,
      ].map((v) => (v === null || v === undefined ? '' : String(v))),
    })),
    ...briefs.map((b) => ({
      sql: `INSERT INTO research_briefs (id, slug, query, query_norm, topic_tag, verdict_badge, summary_md, x_sentiment_score, key_risks_json, telemetry_json, is_public, is_listed, author_user_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS INTEGER), ?, ?, CAST(? AS INTEGER), CAST(? AS INTEGER), NULLIF(?, ''), ?)
            ON CONFLICT(slug) DO UPDATE SET
              query = excluded.query,
              query_norm = excluded.query_norm,
              topic_tag = excluded.topic_tag,
              verdict_badge = excluded.verdict_badge,
              summary_md = excluded.summary_md,
              x_sentiment_score = excluded.x_sentiment_score,
              key_risks_json = excluded.key_risks_json,
              telemetry_json = excluded.telemetry_json,
              is_public = excluded.is_public,
              is_listed = excluded.is_listed,
              author_user_id = excluded.author_user_id,
              created_at = excluded.created_at`,
      params: [
        b.id,
        b.slug,
        b.query,
        String(b.query ?? '').trim().toLowerCase(),
        b.topicTag,
        b.verdictBadge,
        b.summaryMd,
        b.xSentimentScore,
        JSON.stringify(b.keyRisks),
        JSON.stringify(b.telemetry),
        b.isPublic !== false ? 1 : 0,
        b.isListed !== false ? 1 : 0,
        b.authorUserId ?? 'max-block',
        b.createdAt,
      ].map((v) => (v === null || v === undefined ? '' : String(v))),
    })),
  ];
}

function pruneRetiredD1Rows(roasts, briefs, { targetArgs, dryRun, useRemote, allowEmptyPrune, forcePrune }) {
  const activeRoastSlugs = new Set(roasts.map((r) => r.slug));
  const activeBriefSlugs = new Set(briefs.map((b) => b.slug));

  const inspectBatch = [
    { sql: "SELECT slug FROM roast_signals WHERE origin = 'editorial'" },
    { sql: "SELECT slug FROM research_briefs WHERE author_user_id = 'max-block'" },
  ];
  const out = runCfWithRetry(
    ['d1', 'raw', D1_ID, ...targetArgs, '--batch', JSON.stringify(inspectBatch)],
    { label: 'D1 prune inspect' }
  );
  const parsed = extractJsonFromOutput(out);
  if (!Array.isArray(parsed) || parsed.length < 2) {
    console.warn('WARN: Unable to parse D1 rows for pruning; skipping D1 prune.');
    return;
  }

  const existingRoasts = (parsed[0]?.results?.rows || []).map((row) => row[0]);
  const existingBriefs = (parsed[1]?.results?.rows || []).map((row) => row[0]);
  const retiredRoasts = existingRoasts.filter((s) => !activeRoastSlugs.has(s));
  const retiredBriefs = existingBriefs.filter((s) => !activeBriefSlugs.has(s));

  if (existingRoasts.length > 0 && activeRoastSlugs.size === 0 && !allowEmptyPrune) {
    throw new Error('Refusing to prune all roast_signals from an empty collection (pass --allow-empty-prune to override).');
  }
  if (existingBriefs.length > 0 && activeBriefSlugs.size === 0 && !allowEmptyPrune) {
    throw new Error('Refusing to prune all max-block research_briefs from an empty collection (pass --allow-empty-prune to override).');
  }
  if (
    !forcePrune &&
    !dryRun &&
    ((existingRoasts.length > 0 && retiredRoasts.length / existingRoasts.length > 0.5) ||
      (existingBriefs.length > 0 && retiredBriefs.length / existingBriefs.length > 0.5))
  ) {
    throw new Error(
      `Refusing mass D1 prune (>50% removal: ${retiredRoasts.length}/${existingRoasts.length} roasts, ${retiredBriefs.length}/${existingBriefs.length} briefs). Pass --force-prune to confirm.`
    );
  }

  if (!retiredRoasts.length && !retiredBriefs.length) {
    console.log(`D1 prune (${useRemote ? 'remote' : 'local'}): 0 retired rows.`);
    return;
  }

  console.log(
    `D1 prune (${useRemote ? 'remote' : 'local'}): ${retiredRoasts.length} retired roast(s), ${retiredBriefs.length} retired brief(s).`
  );
  if (retiredRoasts.length) console.log(`  Roasts to remove: ${retiredRoasts.join(', ')}`);
  if (retiredBriefs.length) console.log(`  Briefs to remove: ${retiredBriefs.join(', ')}`);
  if (dryRun) return;

  const delBatch = [];
  if (retiredRoasts.length) {
    delBatch.push({
      sql: `DELETE FROM roast_signals WHERE slug IN (${retiredRoasts.map(() => '?').join(', ')})`,
      params: retiredRoasts.map(String),
    });
  }
  if (retiredBriefs.length) {
    delBatch.push({
      sql: `DELETE FROM research_briefs WHERE slug IN (${retiredBriefs.map(() => '?').join(', ')})`,
      params: retiredBriefs.map(String),
    });
  }
  runCfWithRetry(['d1', 'raw', D1_ID, ...targetArgs, '--batch', JSON.stringify(delBatch)], {
    label: 'D1 prune delete',
  });
}

function listAllR2Cartoons(targetArgs) {
  const allObjects = [];
  const seenKeys = new Set();
  let startAfter = null;

  for (let page = 0; page < 20; page++) {
    const args = ['r2', 'objects', 'list', '--bucket-name', R2_BUCKET, '--prefix', 'cartoons/', '--per-page', '100', ...targetArgs];
    if (startAfter) args.push('--start-after', startAfter);
    const out = runCfWithRetry(args, { label: `R2 prune list (page ${page + 1})` });
    const parsed = extractJsonFromOutput(out);
    const batch = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.objects)
        ? parsed.objects
        : Array.isArray(parsed?.result)
          ? parsed.result
          : null;
    if (!batch) {
      return null;
    }
    if (!batch.length) break;
    let added = 0;
    for (const item of batch) {
      if (item?.key && !seenKeys.has(item.key)) {
        seenKeys.add(item.key);
        allObjects.push(item);
        added++;
      }
    }
    if (batch.length < 100 || added === 0) break;
    startAfter = batch[batch.length - 1].key;
  }
  return allObjects;
}

function pruneOrphanedR2Cartoons(roasts, { targetArgs, dryRun, useRemote, allowEmptyPrune, forcePrune }) {
  const activeKeys = new Set(roasts.map((r) => r.mediaR2Key).filter(Boolean));
  if (activeKeys.size === 0 && !allowEmptyPrune) {
    throw new Error('Refusing to prune R2 cartoons/* with zero active mediaR2Key entries (pass --allow-empty-prune to override).');
  }

  const objects = listAllR2Cartoons(targetArgs);
  if (!Array.isArray(objects)) {
    console.warn('WARN: Unable to parse R2 object listing for pruning; skipping R2 prune.');
    return;
  }
  const orphans = objects.map((o) => o.key).filter((k) => k && !activeKeys.has(k));
  if (!forcePrune && !dryRun && objects.length > 0 && orphans.length / objects.length > 0.5) {
    throw new Error(
      `Refusing mass R2 prune (>50% removal: ${orphans.length}/${objects.length} objects). Pass --force-prune to confirm.`
    );
  }
  if (!orphans.length) {
    console.log(`R2 prune (${useRemote ? 'remote' : 'local'}): 0 orphaned cartoon objects.`);
    return;
  }
  console.log(`R2 prune (${useRemote ? 'remote' : 'local'}): ${orphans.length} orphaned cartoon object(s): ${orphans.join(', ')}`);
  if (dryRun) return;

  for (const key of orphans) {
    runCfWithRetry(['r2', 'objects', 'delete', key, '--bucket-name', R2_BUCKET, '--force', ...targetArgs], {
      label: `R2 delete ${key}`,
    });
  }
}

function preflightPruneThresholds(roasts, briefs, { targetArgs, skipD1, skipMedia, allowEmptyPrune, forcePrune }) {
  const activeRoastSlugs = new Set(roasts.map((r) => r.slug));
  const activeBriefSlugs = new Set(briefs.map((b) => b.slug));
  const activeKeys = new Set(roasts.map((r) => r.mediaR2Key).filter(Boolean));

  if (!allowEmptyPrune) {
    if (!skipMedia && activeKeys.size === 0) {
      throw new Error('Refusing --prune media sync with zero roast mediaR2Key entries (pass --allow-empty-prune to override).');
    }
    if (!skipD1 && activeRoastSlugs.size === 0) {
      throw new Error('Refusing to prune all roast_signals from an empty collection (pass --allow-empty-prune to override).');
    }
    if (!skipD1 && activeBriefSlugs.size === 0) {
      throw new Error('Refusing to prune all max-block research_briefs from an empty collection (pass --allow-empty-prune to override).');
    }
  }

  if (forcePrune) return;

  if (!skipD1) {
    let parsed = null;
    try {
      const inspectBatch = [
        { sql: "SELECT slug FROM roast_signals WHERE origin = 'editorial'" },
        { sql: "SELECT slug FROM research_briefs WHERE author_user_id = 'max-block'" },
      ];
      const out = runCfWithRetry(
        ['d1', 'raw', D1_ID, ...targetArgs, '--batch', JSON.stringify(inspectBatch)],
        { label: 'D1 prune preflight' }
      );
      parsed = extractJsonFromOutput(out);
    } catch {
      parsed = null;
    }
    if (Array.isArray(parsed) && parsed.length >= 2) {
      const existingRoasts = (parsed[0]?.results?.rows || []).map((row) => row[0]);
      const existingBriefs = (parsed[1]?.results?.rows || []).map((row) => row[0]);
      const retiredRoasts = existingRoasts.filter((s) => !activeRoastSlugs.has(s));
      const retiredBriefs = existingBriefs.filter((s) => !activeBriefSlugs.has(s));
      if (
        (existingRoasts.length > 0 && retiredRoasts.length / existingRoasts.length > 0.5) ||
        (existingBriefs.length > 0 && retiredBriefs.length / existingBriefs.length > 0.5)
      ) {
        throw new Error(
          `Refusing mass D1 prune (>50% removal: ${retiredRoasts.length}/${existingRoasts.length} roasts, ${retiredBriefs.length}/${existingBriefs.length} briefs). Pass --force-prune to confirm.`
        );
      }
    }
  }

  if (!skipMedia) {
    try {
      const objects = listAllR2Cartoons(targetArgs);
      if (Array.isArray(objects) && objects.length > 0) {
        const orphans = objects.map((o) => o.key).filter((k) => k && !activeKeys.has(k));
        if (orphans.length / objects.length > 0.5) {
          throw new Error(
            `Refusing mass R2 prune (>50% removal: ${orphans.length}/${objects.length} objects). Pass --force-prune to confirm.`
          );
        }
      }
    } catch (err) {
      if (String(err?.message || '').includes('Refusing mass R2 prune')) throw err;
    }
  }
}

export function cmdSync(flags = {}) {
  const useRemote = Boolean(flags.remote);
  const dryRun = Boolean(flags['dry-run']);
  const skipD1 = Boolean(flags['skip-d1']);
  const skipMedia = Boolean(flags['skip-media']);
  const pruneOnly = Boolean(flags['prune-only']);
  const skipPrune = Boolean(flags['skip-prune']);
  const shouldPrune = pruneOnly || (Boolean(flags.prune) && !skipPrune);
  const forceUpload = Boolean(flags['force-upload']);
  const allowEmptyPrune = Boolean(flags['allow-empty-prune']);
  const forcePrune = Boolean(flags['force-prune']);
  const targetArgs = useRemote ? [] : ['--local'];

  const roastsDir = flags.roastsDir ? path.resolve(flags.roastsDir) : ROASTS_DIR;
  const briefsDir = flags.briefsDir ? path.resolve(flags.briefsDir) : BRIEFS_DIR;
  const roasts = loadAllRoasts(roastsDir);
  const briefs = loadAllBriefs(briefsDir);

  if (dryRun) {
    console.log(
      `[dry-run] Would sync ${roasts.length} roasts & ${briefs.length} briefs from src/content/{roasts,briefs}/ to ${useRemote ? 'remote' : 'local'} (${pruneOnly ? 'prune-only' : 'upsert'}).`
    );
    if (shouldPrune) {
      if (!skipD1) pruneRetiredD1Rows(roasts, briefs, { targetArgs, dryRun: true, useRemote, allowEmptyPrune, forcePrune });
      if (!skipMedia) pruneOrphanedR2Cartoons(roasts, { targetArgs, dryRun: true, useRemote, allowEmptyPrune, forcePrune });
    }
    console.log('Dry-run complete.');
    return;
  }

  if (shouldPrune) {
    preflightPruneThresholds(roasts, briefs, {
      targetArgs,
      skipD1,
      skipMedia,
      allowEmptyPrune,
      forcePrune,
    });
  }

  if (pruneOnly) {
    if (!skipD1) {
      pruneRetiredD1Rows(roasts, briefs, { targetArgs, dryRun: false, useRemote, allowEmptyPrune, forcePrune });
    }
    if (!skipMedia) {
      pruneOrphanedR2Cartoons(roasts, { targetArgs, dryRun: false, useRemote, allowEmptyPrune, forcePrune });
    }
    console.log('Prune-only sync complete.');
    return;
  }

  if (!skipD1) {
    const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
    console.log(`Applying schema.sql & checking migrations on D1 (${useRemote ? 'remote' : 'local'})...`);
    ensureD1SchemaUpToDate({ targetArgs, schemaSql, dryRun: false, useRemote });

    const batchStatements = buildD1BatchStatements(roasts, briefs);
    console.log(`Applying ${batchStatements.length} D1 statements (${useRemote ? 'remote' : 'local'})...`);
    runCfWithRetry(['d1', 'raw', D1_ID, ...targetArgs, '--batch', JSON.stringify(batchStatements)], {
      label: 'D1 upsert batch',
    });

    if (shouldPrune) {
      pruneRetiredD1Rows(roasts, briefs, { targetArgs, dryRun: false, useRemote, allowEmptyPrune, forcePrune });
    }
  }

  if (!skipMedia) {
    const keys = roasts.map((r) => r.mediaR2Key).filter(Boolean);
    const filesToUpload = keys.length
      ? keys.map((k) => ({ key: k, fullPath: path.join(ROOT, 'public/images', k) }))
      : allowEmptyPrune
        ? []
        : fs
            .readdirSync(CARTOONS_DIR)
            .filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f))
            .map((f) => ({ key: `cartoons/${f}`, fullPath: path.join(CARTOONS_DIR, f) }));

    for (const { fullPath } of filesToUpload) {
      if (!fs.existsSync(fullPath)) throw new Error(`Missing media asset for R2 upload: ${fullPath}`);
    }

    let existingObjects = null;
    if (!forceUpload) {
      try {
        existingObjects = listAllR2Cartoons(targetArgs);
      } catch {
        existingObjects = [];
      }
    }
    const { toUpload, skipped } = selectChangedR2Uploads(filesToUpload, existingObjects, { forceUpload });

    for (const { key, fullPath } of toUpload) {
      const ext = path.extname(fullPath).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      console.log(`Uploading ${key} to R2 (${useRemote ? 'remote' : 'local'})...`);
      runCfWithRetry(
        ['r2', 'objects', 'put', key, '--bucket-name', R2_BUCKET, '--content-type', mime, '--file', fullPath, ...targetArgs],
        { label: `R2 put ${key}` }
      );
    }
    console.log(
      `R2 sync (${useRemote ? 'remote' : 'local'}): uploaded ${toUpload.length}, skipped ${skipped.length} unchanged (MD5/ETag match).`
    );

    if (shouldPrune) {
      pruneOrphanedR2Cartoons(roasts, { targetArgs, dryRun: false, useRemote, allowEmptyPrune, forcePrune });
    }
  }

  console.log('D1 + R2 sync complete.');
}
