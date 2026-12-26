import fs from 'node:fs';
import path from 'node:path';
import { RELEASES_DIR } from '../lib/config.mjs';
import { findExecutable } from '../lib/fs-utils.mjs';
import { checkCfAuth } from '../lib/cf-exec.mjs';

export function cmdPreflight(flags) {
  const issues = [];
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const cjpeg = findExecutable(['/opt/homebrew/opt/mozjpeg/bin/cjpeg', 'cjpeg']);
  const jpegtran = findExecutable(['/opt/homebrew/opt/mozjpeg/bin/jpegtran', 'jpegtran']);
  const oxipng = findExecutable(['oxipng']);
  const pngquant = findExecutable(['pngquant']);
  const sips = findExecutable(['sips']);

  console.log('=== BLOCKING Editorial Preflight ===');
  console.log(`Node:     v${process.versions.node} ${nodeMajor >= 20 ? '(OK)' : '(WARN: <20)'}`);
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

  const date = typeof flags.date === 'string' ? flags.date : null;
  if (date) {
    const releaseDir = path.join(RELEASES_DIR, date);
    console.log(`Release:  ${releaseDir} (${fs.existsSync(releaseDir) ? 'exists' : 'not scaffolded yet'})`);
    if (fs.existsSync(releaseDir)) {
      const shards = fs.readdirSync(releaseDir).filter((f) => f.endsWith('.json') && f !== 'fact-ledger.json');
      const hasLedger = fs.existsSync(path.join(releaseDir, 'fact-ledger.json'));
      console.log(`Ledger:   ${hasLedger ? 'fact-ledger.json present' : 'not created yet (optional: scaffold --kind fact-ledger)'}`);
      console.log(`Shards:   ${shards.length ? shards.join(', ') : 'none'}`);
    }
  }

  if (issues.length) {
    console.error('\nPreflight issues:');
    for (const i of issues) console.error(` - ${i}`);
    process.exit(1);
  }
  console.log('\nPreflight OK.');
}
