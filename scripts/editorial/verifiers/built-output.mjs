import fs from 'node:fs';
import path from 'node:path';
import { BUILT_ASSETS_DIR, ROOT } from '../lib/config.mjs';

export function verifyBuiltOutput(ctx) {
  const { reports, learn, terms, expectedCatalog, editorial, errors } = ctx;

  if (!fs.existsSync(BUILT_ASSETS_DIR)) {
    errors.push(`Missing built output directory: ${path.relative(ROOT, BUILT_ASSETS_DIR)} (run \`pnpm run build\` first)`);
    return;
  }

  for (const r of reports) {
    const htmlPath = path.join(BUILT_ASSETS_DIR, 'reports', r.slug, 'index.html');
    if (!fs.existsSync(htmlPath)) errors.push(`Missing built report HTML: ${path.relative(ROOT, htmlPath)}`);
    else if (/<Term\b/i.test(fs.readFileSync(htmlPath, 'utf8'))) {
      errors.push(`Uncompiled <Term tag in ${r.slug}/index.html`);
    }
  }

  for (const l of learn) {
    const htmlPath = path.join(BUILT_ASSETS_DIR, 'learn', l.slug, 'index.html');
    if (!fs.existsSync(htmlPath)) errors.push(`Missing built learn HTML: ${path.relative(ROOT, htmlPath)}`);
    else if (/<Term\b/i.test(fs.readFileSync(htmlPath, 'utf8'))) {
      errors.push(`Uncompiled <Term tag in ${l.slug}/index.html`);
    }
  }

  const llmsPath = path.join(BUILT_ASSETS_DIR, 'llms.txt');
  if (!fs.existsSync(llmsPath)) {
    errors.push('Missing built llms.txt');
  } else {
    const llms = fs.readFileSync(llmsPath, 'utf8');
    if (!llms.includes(`Deep Dive Reports (${expectedCatalog.reports.length} Monographs)`)) {
      errors.push(`llms.txt report count mismatch (expected ${expectedCatalog.reports.length})`);
    }
    if (!llms.includes(`Learn Hub (${expectedCatalog.learn.length} Guided Lessons)`)) {
      errors.push(`llms.txt learn count mismatch (expected ${expectedCatalog.learn.length})`);
    }
    if (!llms.includes(`Glossary (${terms.length} Terms)`)) {
      errors.push(`llms.txt glossary count mismatch (expected ${terms.length})`);
    }
  }

  for (const r of editorial?.roastSignals || []) {
    if (r.mediaR2Key) {
      const builtImg = path.join(BUILT_ASSETS_DIR, 'images', r.mediaR2Key);
      if (!fs.existsSync(builtImg)) {
        errors.push(`Missing cartoon in built assets: ${path.relative(ROOT, builtImg)}`);
      }
    }
  }
}
