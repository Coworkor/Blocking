/**
 * Pure domain CRUD store for Glossary terms (`src/content/glossary/terms.json`).
 * Enforces ID uniqueness, related-edge integrity, optional bidirectional link
 * maintenance, and inbound article/peer delete guards (`--clean-related`).
 */

import fs from 'node:fs';
import { GLOSSARY_PATH } from '../lib/config.mjs';
import { formatEntryLinks, loadContentInventory } from '../lib/inventory-index.mjs';
import { findInboundReferences } from '../lib/content-refs.mjs';

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function loadTerms(glossaryPath) {
  if (!fs.existsSync(glossaryPath)) return [];
  return JSON.parse(fs.readFileSync(glossaryPath, 'utf8'));
}

function saveTerms(glossaryPath, terms, dryRun) {
  if (!dryRun) {
    fs.writeFileSync(glossaryPath, JSON.stringify(terms, null, 2) + '\n', 'utf8');
  }
}

function validateTerm(term, allIds) {
  const errors = [];
  if (!ID_RE.test(String(term.id || ''))) {
    errors.push(`Invalid glossary id '${term.id}' (expected lowercase kebab-case).`);
  }
  for (const field of ['term', 'category', 'plain_english', 'cynics_translation']) {
    if (typeof term[field] !== 'string' || !term[field].trim()) {
      errors.push(`Glossary term '${term.id}' requires non-empty string '${field}'.`);
    }
  }
  if (!Array.isArray(term.related)) {
    errors.push(`Glossary term '${term.id}' requires 'related' array.`);
  } else {
    const seen = new Set();
    for (const rel of term.related) {
      if (rel === term.id) {
        errors.push(`Glossary term '${term.id}' cannot reference itself in related[].`);
      } else if (seen.has(rel)) {
        errors.push(`Glossary term '${term.id}' has duplicate related id '${rel}'.`);
      } else if (!allIds.has(rel)) {
        errors.push(`Glossary term '${term.id}' references unknown related id '${rel}'.`);
      }
      seen.add(rel);
    }
  }
  if (errors.length) throw new Error(errors.join('\n'));
}

function decorateTerm(term, citedBy = []) {
  const itemPath = `/glossary/#${term.id}`;
  const base = {
    type: 'glossary',
    ...term,
    slug: term.id,
    title: term.term,
    citedBy,
    citedByCount: citedBy.length,
    path: itemPath,
    url: `https://blocking.net${itemPath}`,
  };
  return { ...base, ...formatEntryLinks(base) };
}

export function listGlossaryRecords(filters = {}, opts = {}) {
  const inv = loadContentInventory(opts);
  let items = inv.glossary.map((g) => decorateTerm(g, g.citedBy));

  if (filters.category) {
    const needle = String(filters.category).toLowerCase();
    items = items.filter((t) => String(t.category || '').toLowerCase().includes(needle));
  }
  if (filters.orphan) {
    items = items.filter((t) => t.citedByCount === 0);
  }
  if (filters.query) {
    const needle = String(filters.query).toLowerCase();
    items = items.filter((t) =>
      `${t.id} ${t.term} ${t.category} ${t.plain_english} ${t.cynics_translation}`
        .toLowerCase()
        .includes(needle)
    );
  }

  const sort = String(filters.sort || 'id').toLowerCase();
  const dir = filters.order ? (String(filters.order).toLowerCase() === 'asc' ? 1 : -1) : sort === 'citations' ? -1 : 1;
  items.sort((a, b) => {
    if (sort === 'citations') return (a.citedByCount - b.citedByCount) * dir || a.id.localeCompare(b.id);
    if (sort === 'term' || sort === 'title') return a.term.localeCompare(b.term) * dir;
    if (sort === 'category') return a.category.localeCompare(b.category) * dir || a.id.localeCompare(b.id);
    return a.id.localeCompare(b.id) * dir;
  });

  const total = items.length;
  const offset = filters.offset && Number(filters.offset) > 0 ? Number(filters.offset) : 0;
  const limit = filters.limit && Number(filters.limit) > 0 ? Number(filters.limit) : null;
  const sliced = limit ? items.slice(offset, offset + limit) : items.slice(offset);
  return { total, items: sliced };
}

export function getGlossaryRecord(id, opts = {}) {
  const inv = loadContentInventory(opts);
  const found = inv.glossary.find((g) => g.id === id);
  if (!found) return null;
  const inboundRefs = findInboundReferences('glossary', id, opts);
  return {
    ...decorateTerm(found, found.citedBy),
    referencedByRelated: inboundRefs.glossaryRelatedRefs,
    inboundRefs,
  };
}

export function createGlossaryRecord(
  payload,
  { dryRun = false, force = false, bidirectional = false, opts = {} } = {}
) {
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;
  const terms = loadTerms(glossaryPath);
  const id = String(payload.id || '').trim();
  if (!id) throw new Error("'id' is required to create a glossary term.");

  const existingIdx = terms.findIndex((t) => t.id === id);
  if (existingIdx >= 0 && !force) {
    throw new Error(`Glossary term '${id}' already exists (use 'update' or pass --force).`);
  }

  const record = {
    id,
    term: String(payload.term || payload.title || '').trim(),
    category: String(payload.category || '').trim(),
    plain_english: String(payload.plain_english || '').trim(),
    cynics_translation: String(payload.cynics_translation || '').trim(),
    related: Array.isArray(payload.related) ? payload.related.map(String).filter(Boolean) : [],
  };

  const allIds = new Set(terms.map((t) => t.id));
  allIds.add(id);
  validateTerm(record, allIds);

  if (existingIdx >= 0) terms[existingIdx] = record;
  else terms.push(record);

  const reciprocatedIn = [];
  if (bidirectional) {
    for (const relId of record.related) {
      const peer = terms.find((t) => t.id === relId);
      if (peer && !peer.related.includes(id)) {
        peer.related = [...peer.related, id];
        reciprocatedIn.push(relId);
      }
    }
  }

  saveTerms(glossaryPath, terms, dryRun);
  return {
    action: 'create',
    kind: 'glossary',
    id,
    dryRun,
    glossaryPath,
    reciprocatedIn,
    record: decorateTerm(record),
  };
}

export function updateGlossaryRecord(
  id,
  patch,
  { dryRun = false, addRelated = [], removeRelated = [], opts = {} } = {}
) {
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;
  const terms = loadTerms(glossaryPath);
  const idx = terms.findIndex((t) => t.id === id);
  if (idx === -1) {
    throw new Error(`Glossary term '${id}' not found.`);
  }
  if (patch.id && patch.id !== id) {
    throw new Error(`Cannot mutate glossary id via update ('${id}' -> '${patch.id}'). Delete and recreate instead.`);
  }

  const next = { ...terms[idx] };
  for (const field of ['term', 'category', 'plain_english', 'cynics_translation']) {
    if (patch[field] !== undefined) next[field] = String(patch[field]).trim();
  }
  if (patch.related !== undefined) {
    if (!Array.isArray(patch.related)) throw new Error("'related' must be an array.");
    next.related = patch.related.map(String).filter(Boolean);
  } else {
    next.related = Array.isArray(next.related) ? [...next.related] : [];
  }

  for (const rel of addRelated) {
    if (rel && !next.related.includes(rel)) next.related.push(rel);
  }
  if (removeRelated.length) {
    const rmSet = new Set(removeRelated);
    next.related = next.related.filter((r) => !rmSet.has(r));
  }

  const allIds = new Set(terms.map((t) => t.id));
  validateTerm(next, allIds);
  terms[idx] = next;
  saveTerms(glossaryPath, terms, dryRun);

  return {
    action: 'update',
    kind: 'glossary',
    id,
    dryRun,
    glossaryPath,
    record: decorateTerm(next),
  };
}

export function deleteGlossaryRecord(
  id,
  { dryRun = false, force = false, cleanRelated = false, opts = {} } = {}
) {
  const glossaryPath = opts.glossaryPath ?? GLOSSARY_PATH;
  const terms = loadTerms(glossaryPath);
  const idx = terms.findIndex((t) => t.id === id);
  if (idx === -1) {
    throw new Error(`Glossary term '${id}' not found.`);
  }

  const inboundRefs = findInboundReferences('glossary', id, opts);
  if (inboundRefs.articleRefs.length > 0 && !force) {
    const refs = inboundRefs.articleRefs.map((r) => `[${r.type}] ${r.slug}`).join(', ');
    throw new Error(
      `Refusing to delete glossary term '${id}' — still cited by ${inboundRefs.articleRefs.length} article(s): ${refs}. Update citations or pass --force.`
    );
  }
  if (inboundRefs.glossaryRelatedRefs.length > 0 && !cleanRelated && !force) {
    const refs = inboundRefs.glossaryRelatedRefs.map((r) => r.id).join(', ');
    throw new Error(
      `Refusing to delete glossary term '${id}' — referenced in related[] of ${inboundRefs.glossaryRelatedRefs.length} term(s): ${refs}. Pass --clean-related or --force.`
    );
  }

  terms.splice(idx, 1);
  const cleanedRelatedIn = [];
  if (cleanRelated) {
    for (const t of terms) {
      if (Array.isArray(t.related) && t.related.includes(id)) {
        t.related = t.related.filter((r) => r !== id);
        cleanedRelatedIn.push(t.id);
      }
    }
  }

  saveTerms(glossaryPath, terms, dryRun);
  return {
    action: 'delete',
    kind: 'glossary',
    id,
    dryRun,
    glossaryPath,
    cleanedRelatedIn,
    inboundRefs,
  };
}
