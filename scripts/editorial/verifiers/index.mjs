import fs from 'node:fs';
import path from 'node:path';
import { LEARN_DIR, REPORTS_DIR } from '../lib/config.mjs';
import { findLatestEditorialJson, listMdxFiles, loadFactLedger, loadGlossary } from '../lib/fs-utils.mjs';
import { readExpectedCatalogData } from '../commands/catalog.mjs';
import { verifyGlossary } from './glossary.mjs';
import { verifyMdxContent } from './mdx-content.mjs';
import { verifySiteShell } from './site-shell.mjs';
import { verifyReleaseBundle } from './release-bundle.mjs';
import { verifyBuiltOutput } from './built-output.mjs';
import { verifyApiMcp } from './api-mcp.mjs';

export function cmdVerify(flags) {
  const { terms, byId } = loadGlossary();
  const reports = listMdxFiles(REPORTS_DIR);
  const learn = listMdxFiles(LEARN_DIR);
  const expectedCatalog = readExpectedCatalogData();

  const editorialPath = findLatestEditorialJson(flags.date);
  const editorial = editorialPath ? JSON.parse(fs.readFileSync(editorialPath, 'utf8')) : null;
  const releaseDate = String(editorial?.releaseDate || (typeof flags.date === 'string' ? flags.date : ''));
  const ledger = loadFactLedger(releaseDate);

  const ctx = {
    flags,
    terms,
    byId,
    reports,
    learn,
    expectedCatalog,
    editorialPath,
    editorial,
    ledger,
    errors: [],
    warnings: [],
  };

  verifyGlossary(ctx);
  verifyMdxContent(ctx);
  verifySiteShell(ctx);
  verifyReleaseBundle(ctx);

  if (flags.built) verifyBuiltOutput(ctx);
  if (flags.api) verifyApiMcp(ctx);

  console.log('\n=== BLOCKING Editorial Contract Verification ===');
  console.log(`Glossary terms:  ${terms.length}`);
  console.log(`Reports:         ${reports.length}`);
  console.log(`Learn guides:    ${learn.length}`);
  if (editorial) {
    console.log(
      `Release bundle:  ${path.basename(editorialPath)} (${editorial.roastSignals?.length || 0} roasts, ${editorial.researchBriefs?.length || 0} briefs)`
    );
  }
  if (ledger) {
    console.log(`Fact ledger:     ${path.basename(ledger.path)} (${ledger.data.canonicalFacts?.length || 0} facts)`);
  }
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
