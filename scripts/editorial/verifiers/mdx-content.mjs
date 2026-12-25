import { LIMITS, TRACK_ORDER } from '../lib/config.mjs';
import { parseFrontmatter } from '../lib/fs-utils.mjs';
import {
  findForbiddenUrls,
  findMdxProseHazards,
  hasUnconvertedMarkers,
} from '../lib/markdown-checks.mjs';

function checkBannedTokens(raw, fileLabel, ledger, errors) {
  const banned = ledger?.data?.bannedLegacyTokens;
  if (!Array.isArray(banned) || !banned.length) return;
  for (const tok of banned) {
    if (tok && raw.includes(String(tok))) {
      errors.push(`${fileLabel} contains banned legacy token from fact-ledger.json: '${tok}'`);
    }
  }
}

export function verifyMdxContent(ctx) {
  const { reports, learn, byId, ledger, errors, warnings } = ctx;

  for (const r of reports) {
    try {
      const { data, body } = parseFrontmatter(r.raw, r.file);
      for (const reqKey of ['title', 'subtitle', 'category', 'readingTime', 'publishedAt', 'keyTakeaways', 'metrics']) {
        if (data[reqKey] === undefined || data[reqKey] === '') {
          errors.push(`Report ${r.file} missing '${reqKey}'`);
        }
      }
      if (!Array.isArray(data.keyTakeaways) || data.keyTakeaways.length === 0) {
        errors.push(`Report ${r.file} must have non-empty keyTakeaways`);
      }
      if (!Array.isArray(data.metrics) || data.metrics.length === 0) {
        errors.push(`Report ${r.file} must have non-empty metrics`);
      } else {
        for (const m of data.metrics) {
          if (!m.label || !m.value || !m.delta) errors.push(`Report ${r.file} has incomplete metric item`);
          if (String(m.label).length > LIMITS.METRIC_LABEL_MAX) {
            warnings.push(`Report ${r.file} metric label >${LIMITS.METRIC_LABEL_MAX} chars may wrap: '${m.label}'`);
          }
          if (String(m.value).length > LIMITS.METRIC_VALUE_MAX) {
            warnings.push(`Report ${r.file} metric value >${LIMITS.METRIC_VALUE_MAX} chars may wrap: '${m.value}'`);
          }
        }
      }
      if (hasUnconvertedMarkers(body)) {
        errors.push(`Report ${r.file} has unconverted manuscript marker [[...]] outside code blocks`);
      }
      for (const tm of body.matchAll(/<Term\s+id=["']([^"']+)["']/g)) {
        if (!byId.has(tm[1])) errors.push(`Report ${r.file} references unknown glossary Term id '${tm[1]}'`);
      }
      for (const hz of findMdxProseHazards(body)) {
        errors.push(`Report ${r.file} MDX hazard — ${hz}`);
      }
      for (const urlErr of findForbiddenUrls(body)) {
        errors.push(`Report ${r.file}: ${urlErr}`);
      }
      checkBannedTokens(r.raw, `Report ${r.file}`, ledger, errors);
    } catch (e) {
      errors.push(e.message);
    }
  }

  for (const l of learn) {
    try {
      const { data, body } = parseFrontmatter(l.raw, l.file);
      for (const reqKey of ['title', 'track', 'stepOrder', 'summary', 'duration']) {
        if (data[reqKey] === undefined || data[reqKey] === '') {
          errors.push(`Learn ${l.file} missing '${reqKey}'`);
        }
      }
      if (!Object.hasOwn(TRACK_ORDER, String(data.track))) {
        errors.push(`Learn ${l.file} invalid track '${data.track}'`);
      }
      if (hasUnconvertedMarkers(body)) {
        errors.push(`Learn ${l.file} has unconverted manuscript marker [[...]] outside code blocks`);
      }
      for (const tm of body.matchAll(/<Term\s+id=["']([^"']+)["']/g)) {
        if (!byId.has(tm[1])) errors.push(`Learn ${l.file} references unknown glossary Term id '${tm[1]}'`);
      }
      for (const hz of findMdxProseHazards(body)) {
        errors.push(`Learn ${l.file} MDX hazard — ${hz}`);
      }
      for (const urlErr of findForbiddenUrls(body)) {
        errors.push(`Learn ${l.file}: ${urlErr}`);
      }
      checkBannedTokens(l.raw, `Learn ${l.file}`, ledger, errors);
    } catch (e) {
      errors.push(e.message);
    }
  }
}
