import fs from 'node:fs';
import { BRIEFS_DIR, LEARN_DIR, REPORTS_DIR, ROASTS_DIR } from '../lib/config.mjs';
import { findExecutable, listJsonFiles, listMdxFiles, loadGlossary } from '../lib/fs-utils.mjs';
import { checkCfAuth } from '../lib/cf-exec.mjs';

export function cmdPreflight() {
  const issues = [];
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const cjpeg = findExecutable(['/opt/homebrew/opt/mozjpeg/bin/cjpeg', 'cjpeg']);
  const jpegtran = findExecutable(['/opt/homebrew/opt/mozjpeg/bin/jpegtran', 'jpegtran']);
  const oxipng = findExecutable(['oxipng']);
  const pngquant = findExecutable(['pngquant']);
  const sips = findExecutable(['sips']);

  console.log('=== BLOCKING Preflight ===');
  console.log(`Node:     v${process.versions.node} ${nodeMajor >= 26 ? '(OK)' : '(WARN: <26)'}`);
  console.log(`cjpeg:    ${cjpeg || 'MISSING (brew install mozjpeg)'}`);
  console.log(`jpegtran: ${jpegtran || 'MISSING (brew install mozjpeg)'}`);
  console.log(`oxipng:   ${oxipng || 'MISSING (brew install oxipng)'}`);
  console.log(`pngquant: ${pngquant || 'optional (brew install pngquant for 65%+ transparent PNGs; or use --to-jpg)'}`);
  console.log(`sips:     ${sips || 'missing (aspect check skipped)'}`);

  if (!cjpeg) issues.push('Missing cjpeg (mozjpeg) for visually lossless Q88 JPG compression');
  if (!jpegtran) issues.push('Missing jpegtran for lossless JPG compression');
  if (!oxipng) issues.push('Missing oxipng for lossless PNG compression');

  const auth = checkCfAuth();
  console.log(
    `cf auth:  ${
      auth.authenticated
        ? `AUTHENTICATED${auth.email ? ` (${auth.email})` : ''} (remote sync & deploy ready)`
        : 'NOT LOGGED IN (local D1/R2 & build ready; run `pnpm exec cf auth login` before prod push)'
    }`
  );

  const reports = listMdxFiles(REPORTS_DIR).length;
  const learn = listMdxFiles(LEARN_DIR).length;
  const roasts = listJsonFiles(ROASTS_DIR).length;
  const briefs = listJsonFiles(BRIEFS_DIR).length;
  const glossary = fs.existsSync('src/content/glossary/terms.json') ? loadGlossary().terms.length : 0;
  console.log(`Content:  ${reports} reports | ${learn} learn | ${roasts} roasts | ${briefs} briefs | ${glossary} glossary terms`);

  if (issues.length) {
    console.error('\nPreflight issues:');
    for (const i of issues) console.error(` - ${i}`);
    process.exit(1);
  }
  console.log('\nPreflight OK.');
}
