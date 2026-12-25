import fs from 'node:fs';
import path from 'node:path';
import {
  BRIEF_VERDICTS,
  CARTOON_PROMPT_KEYS,
  LIMITS,
  PROMPT_OTHER_REQ_KEYS,
  RELEASES_DIR,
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

function checkBannedTokensInRecord(record, label, ledger, errors) {
  const banned = ledger?.data?.bannedLegacyTokens;
  if (!Array.isArray(banned) || !banned.length) return;
  const serialized = JSON.stringify(record);
  for (const tok of banned) {
    if (tok && serialized.includes(String(tok))) {
      errors.push(`${label} contains banned legacy token from fact-ledger.json: '${tok}'`);
    }
  }
}

export function verifyReleaseBundle(ctx) {
  const { editorial, editorialPath, byId, ledger, errors, warnings } = ctx;
  if (!editorial) return;

  const bundleName = path.basename(editorialPath);
  const seenIds = new Set();
  const seenRoastSlugs = new Set();
  const seenBriefSlugs = new Set();

  for (const r of editorial.roastSignals || []) {
    if (seenIds.has(r.id)) errors.push(`Duplicate roast id in ${bundleName}: ${r.id}`);
    seenIds.add(r.id);
    if (r.slug) {
      if (seenRoastSlugs.has(r.slug)) errors.push(`Duplicate roast slug in ${bundleName}: ${r.slug}`);
      seenRoastSlugs.add(r.slug);
    }

    if (!r.slug || !r.title || !r.kicker || !r.roastBody || !r.verdictStamp) {
      errors.push(`Roast '${r.slug || r.id}' missing required fields`);
    }
    if (!r.caption || !String(r.caption).trim()) {
      errors.push(`Roast '${r.slug || r.id}' missing companion editorial caption`);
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
      const assetFile = path.join(ROOT, 'public/images', r.mediaR2Key);
      if (!fs.existsSync(assetFile)) errors.push(`Missing cartoon image file: ${path.relative(ROOT, assetFile)}`);
    }

    const bodyLeaks = findPlainJsxMarkdownLeaks(r.roastBody);
    if (bodyLeaks.length) {
      errors.push(`Roast '${r.slug}' roastBody renders as plain JSX text and must not contain ${bodyLeaks.join(' or ')}`);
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
    checkBannedTokensInRecord(r, `Roast '${r.slug || r.id}'`, ledger, errors);
  }

  for (const b of editorial.researchBriefs || []) {
    if (seenIds.has(b.id)) errors.push(`Duplicate brief id in ${bundleName}: ${b.id}`);
    seenIds.add(b.id);
    if (b.slug) {
      if (seenBriefSlugs.has(b.slug)) errors.push(`Duplicate brief slug in ${bundleName}: ${b.slug}`);
      seenBriefSlugs.add(b.slug);
    }

    if (!b.slug || !b.query || !b.topicTag || !b.verdictBadge || !b.summaryMd) {
      errors.push(`Brief '${b.slug || b.id}' missing required fields`);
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
    for (const gm of b.summaryMd.matchAll(/\/glossary\/#([a-z0-9-]+)/g)) {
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
    const briefBtNums = findExcessiveBacktickNumbers(b.summaryMd);
    if (briefBtNums.length > 5) {
      warnings.push(
        `Brief '${b.slug}' wraps ${briefBtNums.length} plain prose numbers/quotes in backticks (e.g. ${briefBtNums.slice(0, 3).map((x) => `\`${x}\``).join(', ')})`
      );
    }
    if (countInternalArticleLinks(b.summaryMd) === 0) {
      warnings.push(`Brief '${b.slug}' has 0 internal cross-links to /reports/, /learn/, or /signals/`);
    }
    checkBannedTokensInRecord(b, `Brief '${b.slug || b.id}'`, ledger, errors);
  }

  const releaseDateTag = String(editorial.releaseDate || '');
  const promptsDir = releaseDateTag ? path.join(RELEASES_DIR, releaseDateTag, 'prompts') : '';
  if (promptsDir && fs.existsSync(promptsDir)) {
    const promptFiles = new Set(fs.readdirSync(promptsDir).filter((f) => f.endsWith('.json')));

    // 1-to-1 check: every active roast must have a matching prompts/<slug>.json file
    for (const r of editorial.roastSignals || []) {
      if (r.slug && !promptFiles.has(`${r.slug}.json`)) {
        errors.push(`Missing cartoon prompt file for roast '${r.slug}': ${path.relative(ROOT, path.join(promptsDir, `${r.slug}.json`))}`);
      }
    }

    for (const pf of promptFiles) {
      const pObj = JSON.parse(fs.readFileSync(path.join(promptsDir, pf), 'utf8'));
      for (const reqKey of CARTOON_PROMPT_KEYS) {
        const val = pObj[reqKey];
        const empty =
          val === undefined ||
          val === null ||
          val === '' ||
          (Array.isArray(val) && val.length === 0) ||
          (typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length === 0);
        if (empty) {
          errors.push(`Cartoon prompt ${pf} missing or empty required field '${reqKey}'`);
        }
      }
      if (pObj.other_requirements && typeof pObj.other_requirements === 'object' && !Array.isArray(pObj.other_requirements)) {
        for (const subKey of PROMPT_OTHER_REQ_KEYS) {
          const subVal = pObj.other_requirements[subKey];
          if (subVal === undefined || subVal === null || String(subVal).trim() === '') {
            errors.push(`Cartoon prompt ${pf} missing or empty other_requirements.${subKey}`);
          }
        }
      }
    }
  }
}
