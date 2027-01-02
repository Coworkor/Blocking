import fs from 'node:fs';
import path from 'node:path';
import {
  BRIEF_VERDICTS,
  CARTOON_PROMPT_KEYS,
  LIMITS,
  PROMPT_OTHER_REQ_KEYS,
  ROAST_STAMPS,
  ROOT,
} from '../lib/config.mjs';
import {
  countInternalArticleLinks,
  findExcessiveBacktickNumbers,
  findForbiddenUrls,
  findPlainJsxMarkdownLeaks,
  findRedundantSourceUrls,
  findRootOnlyExternalLinks,
  hasUnconvertedMarkers,
} from '../lib/markdown-checks.mjs';

function validateCartoonPromptObject(r, errors) {
  let pObj = r.cartoonPrompt;
  if (typeof pObj === 'string') {
    const trimmed = pObj.trim();
    if (!trimmed) {
      errors.push(`Roast '${r.slug}' missing cartoonPrompt`);
      return;
    }
    if (!trimmed.startsWith('{')) {
      errors.push(`Roast '${r.slug}' cartoonPrompt must be a canonical 5-field JSON object`);
      return;
    }
    try {
      pObj = JSON.parse(trimmed);
    } catch {
      errors.push(`Roast '${r.slug}' cartoonPrompt contains invalid JSON`);
      return;
    }
  }
  if (!pObj || typeof pObj !== 'object' || Array.isArray(pObj)) {
    errors.push(`Roast '${r.slug}' cartoonPrompt must be a canonical 5-field JSON object`);
    return;
  }
  for (const reqKey of CARTOON_PROMPT_KEYS) {
    const val = pObj[reqKey];
    const empty =
      val === undefined ||
      val === null ||
      val === '' ||
      (Array.isArray(val) && val.length === 0) ||
      (typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length === 0);
    if (empty) {
      errors.push(`Roast '${r.slug}' cartoonPrompt missing or empty required field '${reqKey}'`);
    }
  }
  if (
    pObj.other_requirements &&
    typeof pObj.other_requirements === 'object' &&
    !Array.isArray(pObj.other_requirements)
  ) {
    for (const subKey of PROMPT_OTHER_REQ_KEYS) {
      const subVal = pObj.other_requirements[subKey];
      if (subVal === undefined || subVal === null || String(subVal).trim() === '') {
        errors.push(`Roast '${r.slug}' cartoonPrompt missing or empty other_requirements.${subKey}`);
      }
    }
  }
}

export function verifyEditorialCollections(ctx) {
  const { roastFiles = [], briefFiles = [], byId, errors, warnings } = ctx;
  const imagesDir = ctx.imagesDir ?? path.join(ROOT, 'public/images');
  const seenIds = new Set();
  const seenRoastSlugs = new Set();
  const seenBriefSlugs = new Set();

  for (const entry of roastFiles) {
    const r = entry.data || {};
    if (r.slug && entry.slug !== r.slug) {
      errors.push(`Roast file '${entry.file}' basename does not match slug '${r.slug}'`);
    }
    if (r.id) {
      if (seenIds.has(r.id)) errors.push(`Duplicate roast id: ${r.id}`);
      seenIds.add(r.id);
    }
    if (r.slug) {
      if (seenRoastSlugs.has(r.slug)) errors.push(`Duplicate roast slug: ${r.slug}`);
      seenRoastSlugs.add(r.slug);
    }

    if (!r.slug || !r.title || !r.kicker || !r.roastBody || !r.verdictStamp) {
      errors.push(`Roast '${r.slug || entry.slug}' missing required fields`);
    }
    if (!r.caption || !String(r.caption).trim()) {
      errors.push(`Roast '${r.slug || entry.slug}' missing companion editorial caption`);
    } else {
      const cap = String(r.caption).trim();
      if (cap.length > LIMITS.CAPTION_WARN_MAX) {
        warnings.push(
          `Roast '${r.slug}' caption exceeds ${LIMITS.CAPTION_WARN_MAX} chars (${cap.length}); tighten to a sharp 1-line punchline`
        );
      }
      const capLeaks = findPlainJsxMarkdownLeaks(cap);
      if (capLeaks.length) {
        errors.push(`Roast '${r.slug}' caption renders as plain JSX text and must not contain ${capLeaks.join(' or ')}`);
      }
      for (const urlErr of findForbiddenUrls(cap)) {
        errors.push(`Roast '${r.slug}' caption: ${urlErr}`);
      }
    }
    if (!ROAST_STAMPS.has(String(r.verdictStamp).toUpperCase())) {
      warnings.push(`Roast '${r.slug}' uses non-standard verdictStamp '${r.verdictStamp}'`);
    }
    if (!Number.isInteger(r.xHeatScore) || r.xHeatScore < 0 || r.xHeatScore > 100) {
      errors.push(`Roast '${r.slug}' xHeatScore must be integer 0..100`);
    }
    if (!r.mediaR2Key) {
      errors.push(`Roast '${r.slug}' missing mediaR2Key`);
    } else {
      const assetFile = path.join(imagesDir, r.mediaR2Key);
      if (!fs.existsSync(assetFile)) {
        errors.push(`Missing cartoon image file: ${path.relative(ROOT, assetFile)}`);
      }
    }

    const bodyLeaks = findPlainJsxMarkdownLeaks(r.roastBody);
    if (bodyLeaks.length) {
      errors.push(`Roast '${r.slug}' roastBody renders as plain JSX text and must not contain ${bodyLeaks.join(' or ')}`);
    }
    if (/\bMeanwhile,/.test(r.roastBody || '')) {
      warnings.push(`Roast '${r.slug}' uses 'Meanwhile,' news-collage splice — bridge via causal mechanism`);
    }
    for (const urlErr of findForbiddenUrls(`${r.roastBody || ''} ${(r.sourceXUrls || []).join(' ')}`)) {
      errors.push(`Roast '${r.slug}': ${urlErr}`);
    }
    if (!Array.isArray(r.sourceXUrls) || r.sourceXUrls.length === 0) {
      warnings.push(`Roast '${r.slug}' has empty sourceXUrls (add primary source URL when available)`);
    } else {
      for (const issue of findRedundantSourceUrls(r.sourceXUrls)) {
        warnings.push(`Roast '${r.slug}' sourceXUrls: ${issue}`);
      }
    }

    validateCartoonPromptObject(r, errors);
  }

  for (const entry of briefFiles) {
    const b = entry.data || {};
    if (b.slug && entry.slug !== b.slug) {
      errors.push(`Brief file '${entry.file}' basename does not match slug '${b.slug}'`);
    }
    if (b.id) {
      if (seenIds.has(b.id)) errors.push(`Duplicate brief id: ${b.id}`);
      seenIds.add(b.id);
    }
    if (b.slug) {
      if (seenBriefSlugs.has(b.slug)) errors.push(`Duplicate brief slug: ${b.slug}`);
      seenBriefSlugs.add(b.slug);
    }

    if (!b.slug || !b.query || !b.topicTag || !b.verdictBadge || !b.summaryMd) {
      errors.push(`Brief '${b.slug || entry.slug}' missing required fields`);
    }
    if (!BRIEF_VERDICTS.has(String(b.verdictBadge).toUpperCase())) {
      warnings.push(`Brief '${b.slug}' uses non-standard verdictBadge '${b.verdictBadge}'`);
    }
    if (!Number.isInteger(b.xSentimentScore) || b.xSentimentScore < 0 || b.xSentimentScore > 100) {
      errors.push(`Brief '${b.slug}' xSentimentScore must be integer 0..100`);
    }
    if (!Array.isArray(b.keyRisks) || b.keyRisks.length === 0) {
      errors.push(`Brief '${b.slug}' must include non-empty keyRisks`);
    } else {
      for (const risk of b.keyRisks) {
        const leaks = findPlainJsxMarkdownLeaks(risk);
        if (leaks.length) {
          errors.push(`Brief '${b.slug}' keyRisks renders as plain JSX text and must not contain ${leaks.join(' or ')}`);
        }
        for (const urlErr of findForbiddenUrls(String(risk || ''))) {
          errors.push(`Brief '${b.slug}' keyRisks: ${urlErr}`);
        }
      }
    }
    if (!Array.isArray(b.telemetry?.sources) || b.telemetry.sources.length === 0) {
      errors.push(`Brief '${b.slug}' must include non-empty telemetry.sources`);
    } else {
      for (const src of b.telemetry.sources) {
        const leaks = findPlainJsxMarkdownLeaks(src);
        if (leaks.length) {
          errors.push(`Brief '${b.slug}' telemetry.sources renders as plain JSX text and must not contain ${leaks.join(' or ')}`);
        }
        for (const urlErr of findForbiddenUrls(String(src || ''))) {
          errors.push(`Brief '${b.slug}' telemetry.sources: ${urlErr}`);
        }
      }
    }
    if (hasUnconvertedMarkers(b.summaryMd)) {
      errors.push(`Brief '${b.slug}' summaryMd has unconverted manuscript marker [[...]]`);
    }
    if (/<Term\b/i.test(b.summaryMd)) {
      errors.push(`Brief '${b.slug}' summaryMd contains raw <Term> JSX (use [label](/glossary/#id))`);
    }
    for (const gm of String(b.summaryMd || '').matchAll(/\/glossary\/#([a-z0-9-]+)/g)) {
      if (!byId.has(gm[1])) errors.push(`Brief '${b.slug}' links to unknown glossary id '${gm[1]}'`);
    }
    for (const urlErr of findForbiddenUrls(b.summaryMd)) {
      errors.push(`Brief '${b.slug}': ${urlErr}`);
    }
    const briefRootLinks = findRootOnlyExternalLinks(b.summaryMd);
    if (briefRootLinks.length) {
      warnings.push(
        `Brief '${b.slug}' has ${briefRootLinks.length} root-domain-only external link(s) (prefer verified deep primary URL if available; never guess paths)`
      );
    }
    const briefBtNums = findExcessiveBacktickNumbers(b.summaryMd, { allowAngleBrackets: true });
    if (briefBtNums.length > 5) {
      warnings.push(
        `Brief '${b.slug}' wraps ${briefBtNums.length} plain prose numbers/quotes in backticks (e.g. ${briefBtNums.slice(0, 3).map((x) => `\`${x}\``).join(', ')})`
      );
    }
    if (countInternalArticleLinks(b.summaryMd) === 0) {
      warnings.push(`Brief '${b.slug}' has 0 internal cross-links to /reports/, /learn/, or /signals/`);
    }
  }
}
