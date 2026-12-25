import fs from 'node:fs';
import path from 'node:path';
import {
  APP_CSS_PATH,
  BANNED_UI_PATTERNS,
  CATALOG_PATH,
  ROOT,
  STALE_COUNT_PATTERNS,
} from '../lib/config.mjs';
import { walkFiles } from '../lib/fs-utils.mjs';
import { checkCatalogParity } from '../commands/catalog.mjs';

export function verifySiteShell(ctx) {
  const { expectedCatalog, errors } = ctx;

  // 1. Catalog parity
  const currentCatalog = fs.existsSync(CATALOG_PATH) ? fs.readFileSync(CATALOG_PATH, 'utf8') : '';
  errors.push(...checkCatalogParity(expectedCatalog, currentCatalog));

  // 2. Prose code-block CSS invariant
  if (fs.existsSync(APP_CSS_PATH)) {
    const css = fs.readFileSync(APP_CSS_PATH, 'utf8');
    if (!/\.editorial-prose\s+pre\b/.test(css)) {
      errors.push('src/styles/app.css missing .editorial-prose pre styling for fenced code blocks');
    }
  }

  // 3. Cross-site UI drift & retired placeholder scan (excluding content/data archives)
  const shellFiles = walkFiles(
    path.join(ROOT, 'src'),
    ['.astro', '.ts', '.tsx', '.css'],
    new Set(['content', 'data'])
  );

  for (const srcFile of shellFiles) {
    const rel = path.relative(ROOT, srcFile);
    const content = fs.readFileSync(srcFile, 'utf8');

    for (const pat of BANNED_UI_PATTERNS) {
      if (pat.regex.test(content)) {
        errors.push(`Shell regression (${pat.label}) in ${rel}`);
      }
    }

    if (srcFile.endsWith('.astro') || srcFile.endsWith('.tsx') || srcFile.endsWith('.ts')) {
      for (const pat of STALE_COUNT_PATTERNS) {
        if (pat.regex.test(content)) {
          errors.push(`Shell regression (${pat.label}) in ${rel}`);
        }
      }
    }
  }
}
