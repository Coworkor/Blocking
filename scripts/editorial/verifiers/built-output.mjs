import fs from 'node:fs';
import path from 'node:path';
import { BUILT_ASSETS_DIR, ROOT } from '../lib/config.mjs';
import { stripFencedCodeBlocks } from '../lib/markdown-checks.mjs';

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

    const mdPath = path.join(BUILT_ASSETS_DIR, 'reports', `${r.slug}.md`);
    if (!fs.existsSync(mdPath)) {
      errors.push(`Missing built report Markdown mirror: ${path.relative(ROOT, mdPath)}`);
    } else {
      const mdProse = stripFencedCodeBlocks(fs.readFileSync(mdPath, 'utf8'));
      if (/<Term\b/i.test(mdProse)) {
        errors.push(`Unstripped <Term tag in ${r.slug}.md`);
      }
    }
  }

  for (const l of learn) {
    const htmlPath = path.join(BUILT_ASSETS_DIR, 'learn', l.slug, 'index.html');
    if (!fs.existsSync(htmlPath)) errors.push(`Missing built learn HTML: ${path.relative(ROOT, htmlPath)}`);
    else if (/<Term\b/i.test(fs.readFileSync(htmlPath, 'utf8'))) {
      errors.push(`Uncompiled <Term tag in ${l.slug}/index.html`);
    }

    const mdPath = path.join(BUILT_ASSETS_DIR, 'learn', `${l.slug}.md`);
    if (!fs.existsSync(mdPath)) {
      errors.push(`Missing built learn Markdown mirror: ${path.relative(ROOT, mdPath)}`);
    } else {
      const mdProse = stripFencedCodeBlocks(fs.readFileSync(mdPath, 'utf8'));
      if (/<Term\b/i.test(mdProse)) {
        errors.push(`Unstripped <Term tag in ${l.slug}.md`);
      }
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

  const llmsFullPath = path.join(BUILT_ASSETS_DIR, 'llms-full.txt');
  if (!fs.existsSync(llmsFullPath)) {
    errors.push('Missing built llms-full.txt');
  } else {
    const llmsFull = fs.readFileSync(llmsFullPath, 'utf8');
    if (!llmsFull.includes(`PART 1: DEEP DIVE REPORTS (${expectedCatalog.reports.length} MONOGRAPHS)`)) {
      errors.push('llms-full.txt missing full reports section');
    }
    if (!llmsFull.includes(`PART 2: LEARN HUB CURRICULUM (${expectedCatalog.learn.length} GUIDED LESSONS)`)) {
      errors.push('llms-full.txt missing full learn section');
    }
    if (/<Term\b/i.test(stripFencedCodeBlocks(llmsFull))) {
      errors.push('llms-full.txt contains unstripped <Term tags outside code fences');
    }
  }

  const searchIndexJsonPath = path.join(BUILT_ASSETS_DIR, 'search-index.json');
  if (!fs.existsSync(searchIndexJsonPath)) {
    errors.push('Missing built search-index.json');
  } else {
    try {
      const idx = JSON.parse(fs.readFileSync(searchIndexJsonPath, 'utf8'));
      const expectedTotal = expectedCatalog.reports.length + expectedCatalog.learn.length;
      if (!Array.isArray(idx) || idx.length !== expectedTotal) {
        errors.push(`search-index.json count mismatch (expected ${expectedTotal}, got ${Array.isArray(idx) ? idx.length : 'non-array'})`);
      }
    } catch {
      errors.push('search-index.json is invalid JSON');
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
