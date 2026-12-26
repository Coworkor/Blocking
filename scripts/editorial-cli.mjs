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
import { cmdContent } from './editorial/commands/content.mjs';
import { cmdInventory } from './editorial/commands/inventory.mjs';
import { cmdSync } from './editorial/commands/sync.mjs';
import { cmdRelease, cmdReleaseNotes } from './editorial/commands/release.mjs';
import { cmdVerify } from './editorial/verifiers/index.mjs';

function printHelp() {
  console.log(`BLOCKING Editorial & Publishing CLI (modular architecture: scripts/editorial/)

Commands:
  preflight [--date YYYY-MM-DD]
  content <report|learn|roast|brief|glossary> <list|get|create|update|delete> [slug|id] [flags]
  report|learn|roast|brief|glossary <list|get|create|update|delete> [slug|id] [flags]
  inventory [--show <slug|id>] [--check "<pitch>"] [--query "<kw>"] [--links] [--type <all|report|learn|roast|brief|glossary>] [--category <substr>] [--track <track>] [--since YYYY-MM-DD] [--orphan] [--sort <field>] [--order <asc|desc>] [--offset <n>] [--limit <n>] [--date YYYY-MM-DD] [--json]
  scaffold --kind <fact-ledger|release-shard|manuscript|cartoon-prompt|report|learn> ...
  media <source-image-path> --slug <roast-slug> [--quality 88] [--lossless] [--to-jpg] [--out public/images/cartoons]
  assemble --date <YYYY-MM-DD> [--merge-glossary]
  sync-catalog [--write]
  sync [--file src/data/editorial-YYYY-MM-DD.json] [--dry-run] [--remote] [--skip-d1] [--skip-media] [--prune] [--allow-empty-prune] [--force-prune]
  notes [--date YYYY-MM-DD] [--prev YYYY-MM-DD] [--write] [--out <path>] [--json]
  release [--date YYYY-MM-DD] [--dry-run] [--deploy] [--notes] [--skip-media] [--skip-assemble] [--skip-tests] [--skip-check] [--merge-glossary] [--check-live] [--remote] [--message "..."] [--json]
  verify [--date YYYY-MM-DD] [--built] [--api]
`);
}

const COMMANDS = {
  preflight: (_, flags) => cmdPreflight(flags),
  content: (positionals, flags) => cmdContent(positionals, flags),
  report: (positionals, flags) => cmdContent(['report', ...positionals], flags),
  learn: (positionals, flags) => cmdContent(['learn', ...positionals], flags),
  roast: (positionals, flags) => cmdContent(['roast', ...positionals], flags),
  brief: (positionals, flags) => cmdContent(['brief', ...positionals], flags),
  glossary: (positionals, flags) => cmdContent(['glossary', ...positionals], flags),
  inventory: (positionals, flags) => cmdInventory(positionals, flags),
  scaffold: (_, flags) => cmdScaffold(flags),
  media: (positionals, flags) => cmdMedia(positionals, flags),
  assemble: (_, flags) => cmdAssemble(flags),
  'sync-catalog': (_, flags) => cmdSyncCatalog(flags),
  sync: (_, flags) => cmdSync(flags),
  notes: (_, flags) => cmdReleaseNotes(flags),
  release: (_, flags) => cmdRelease(flags),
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
