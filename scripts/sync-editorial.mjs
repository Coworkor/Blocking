#!/usr/bin/env node
/**
 * Thin wrapper for backward-compatible `pnpm run editorial:sync`.
 * Implementation lives in `scripts/editorial/commands/sync.mjs`.
 */

import { parseArgs } from './editorial/lib/args.mjs';
import { cmdSync } from './editorial/commands/sync.mjs';

try {
  const { flags } = parseArgs(['sync', ...process.argv.slice(2)]);
  cmdSync(flags);
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
}
