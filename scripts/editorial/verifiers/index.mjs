import path from 'node:path';
import { BRIEFS_DIR, LEARN_DIR, REPORTS_DIR, ROASTS_DIR, ROOT } from '../lib/config.mjs';
import { listJsonFiles, listMdxFiles, loadAllBriefs, loadAllRoasts, loadGlossary } from '../lib/fs-utils.mjs';
import { readExpectedCatalogData } from '../commands/catalog.mjs';
import { verifyGlossary } from './glossary.mjs';
import { verifyMdxContent } from './mdx-content.mjs';
import { verifySiteShell } from './site-shell.mjs';
import { verifyEditorialCollections } from './editorial-content.mjs';
import { verifyBuiltOutput } from './built-output.mjs';
import { verifyApiMcp } from './api-mcp.mjs';

export function cmdVerify(flags = {}) {
  const { terms, byId } = loadGlossary();
  const reports = listMdxFiles(REPORTS_DIR);
  const learn = listMdxFiles(LEARN_DIR);
  const roastFiles = listJsonFiles(ROASTS_DIR);
  const briefFiles = listJsonFiles(BRIEFS_DIR);
  const roasts = loadAllRoasts(ROASTS_DIR);
  const briefs = loadAllBriefs(BRIEFS_DIR);
  const expectedCatalog = readExpectedCatalogData();

  const ctx = {
    flags,
    terms,
    byId,
    reports,
    learn,
    roastFiles,
    briefFiles,
    roasts,
    briefs,
    imagesDir: path.join(ROOT, 'public/images'),
    expectedCatalog,
    errors: [],
    warnings: [],
  };

  verifyGlossary(ctx);
  verifyMdxContent(ctx);
  verifySiteShell(ctx);
  verifyEditorialCollections(ctx);

  if (flags.built) verifyBuiltOutput(ctx);
  if (flags.api) verifyApiMcp(ctx);

  console.log('\n=== BLOCKING Editorial Contract Verification ===');
  console.log(`Glossary terms:  ${terms.length}`);
  console.log(`Reports:         ${reports.length}`);
  console.log(`Learn guides:    ${learn.length}`);
  console.log(`Daily roasts:    ${roasts.length}`);
  console.log(`Research briefs: ${briefs.length}`);
  if (ctx.warnings.length) {
    console.log(`\nWarnings (${ctx.warnings.length}):`);
    for (const w of ctx.warnings) console.log(` - [WARN] ${w}`);
  }
  if (ctx.errors.length) {
    console.error(`\nErrors (${ctx.errors.length}):`);
    for (const e of ctx.errors) console.error(` - [FAIL] ${e}`);
    process.exit(1);
  }
  console.log('\nVerification PASSED (0 errors; length-neutral SNR policy respected).');
}
