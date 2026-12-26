import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, GLOSSARY_PATH, RELEASES_DIR, ROOT } from '../lib/config.mjs';
import { loadGlossary } from '../lib/fs-utils.mjs';

export function cmdAssemble(flags) {
  const date = String(flags.date || '').trim();
  if (!date) throw new Error('--date YYYY-MM-DD is required for assemble');
  const releaseDir = path.join(RELEASES_DIR, date);
  if (!fs.existsSync(releaseDir)) throw new Error(`Release directory missing: ${releaseDir}`);

  // Only aggregate canonical `direction-*.json` shards (ignoring helper JSONs like fact-ledger.json)
  const shardFiles = fs
    .readdirSync(releaseDir)
    .filter((f) => /^direction-.+\.json$/.test(f))
    .sort();
  if (!shardFiles.length) throw new Error(`No direction-*.json shards found in ${releaseDir}`);

  const roasts = [];
  const briefs = [];
  const glossaryAdds = [];
  const seenRoastSlugs = new Set();
  const seenBriefSlugs = new Set();

  for (const sf of shardFiles) {
    const parsed = JSON.parse(fs.readFileSync(path.join(releaseDir, sf), 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Shard ${sf} must be a JSON object`);
    }
    for (const key of ['roastSignals', 'researchBriefs', 'glossaryAdditions']) {
      if (parsed[key] !== undefined && !Array.isArray(parsed[key])) {
        throw new Error(`Shard ${sf} field '${key}' must be an array`);
      }
    }
    for (const r of parsed.roastSignals || []) {
      if (seenRoastSlugs.has(r.slug)) throw new Error(`Duplicate roast slug across shards: ${r.slug}`);
      seenRoastSlugs.add(r.slug);
      roasts.push(r);
    }
    for (const b of parsed.researchBriefs || []) {
      if (seenBriefSlugs.has(b.slug)) throw new Error(`Duplicate brief slug across shards: ${b.slug}`);
      seenBriefSlugs.add(b.slug);
      briefs.push(b);
    }
    for (const g of parsed.glossaryAdditions || []) {
      glossaryAdds.push(g);
    }
  }

  roasts.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  briefs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const outPath = path.join(DATA_DIR, `editorial-${date}.json`);
  fs.writeFileSync(
    outPath,
    JSON.stringify({ releaseDate: date, roastSignals: roasts, researchBriefs: briefs }, null, 2) + '\n',
    'utf8'
  );
  console.log(`Assembled ${path.relative(ROOT, outPath)} (${roasts.length} roasts, ${briefs.length} briefs from ${shardFiles.length} shards).`);

  if (flags['merge-glossary'] && glossaryAdds.length) {
    const { terms, byId } = loadGlossary();
    let added = 0;
    let updated = 0;
    for (const term of glossaryAdds) {
      if (byId.has(term.id)) {
        const idx = terms.findIndex((t) => t.id === term.id);
        const existingRelated = Array.isArray(terms[idx].related) ? terms[idx].related : [];
        const mergedRelated = [...new Set([...(term.related || []), ...existingRelated])].filter(
          (id) => id && id !== term.id
        );
        terms[idx] = { ...term, related: mergedRelated };
        byId.set(term.id, terms[idx]);
        updated++;
      } else {
        terms.push(term);
        byId.set(term.id, term);
        added++;
      }
    }

    let reciprocated = 0;
    if (!flags['no-bidirectional']) {
      for (const term of glossaryAdds) {
        const active = byId.get(term.id);
        for (const relId of active?.related || []) {
          const peer = byId.get(relId);
          if (peer && relId !== term.id) {
            if (!Array.isArray(peer.related)) peer.related = [];
            if (!peer.related.includes(term.id)) {
              peer.related.push(term.id);
              reciprocated++;
            }
          }
        }
      }
    }

    fs.writeFileSync(GLOSSARY_PATH, JSON.stringify(terms, null, 2) + '\n', 'utf8');
    console.log(
      `Merged glossaryAdditions into terms.json (+${added} added, ${updated} updated, ${reciprocated} reverse related link(s) wired, total ${terms.length}).`
    );
  }
}
