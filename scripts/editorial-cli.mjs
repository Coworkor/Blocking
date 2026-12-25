#!/usr/bin/env node
/**
 * Thin CLI entrypoint for BLOCKING's modular editorial & release toolkit.
 * All implementation lives in focused modules under `scripts/editorial/`.
 */

import { parseArgs } from './editorial/lib/args.mjs';
import { cmdPreflight } from './editorial/commands/preflight.mjs';
import { cmdScaffold } from './editorial/commands/scaffold.mjs';
import { cmdMedia } from './editorial/commands/media.mjs';
import { cmdAssemble } from './editorial/commands/assemble.mjs';
import { cmdSyncCatalog } from './editorial/commands/catalog.mjs';
import { cmdSync } from './editorial/commands/sync.mjs';
import { cmdVerify } from './editorial/verifiers/index.mjs';

function printHelp() {
  console.log(`BLOCKING Editorial & Publishing CLI (modular architecture: scripts/editorial/)

Commands:
  preflight [--date YYYY-MM-DD]
  scaffold --kind <fact-ledger|release-shard|manuscript|cartoon-prompt|report|learn> ...
  media <source-image-path> --slug <roast-slug> [--out public/images/cartoons]
  assemble --date <YYYY-MM-DD> [--merge-glossary]
  sync-catalog [--write]
  sync [--file src/data/editorial-YYYY-MM-DD.json] [--dry-run] [--remote] [--skip-d1] [--skip-media] [--prune] [--allow-empty-prune] [--force-prune]
  verify [--date YYYY-MM-DD] [--built] [--api]
`);
}

const COMMANDS = {
  preflight: (_, flags) => cmdPreflight(flags),
  scaffold: (_, flags) => cmdScaffold(flags),
  media: (positionals, flags) => cmdMedia(positionals, flags),
  assemble: (_, flags) => cmdAssemble(flags),
  'sync-catalog': (_, flags) => cmdSyncCatalog(flags),
  sync: (_, flags) => cmdSync(flags),
  verify: (_, flags) => cmdVerify(flags),
};

try {
  const { command, positionals, flags } = parseArgs(process.argv.slice(2));
  const handler = COMMANDS[command];
  if (handler) handler(positionals, flags);
  else printHelp();
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
}
