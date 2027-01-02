#!/usr/bin/env node
/**
 * Thin CLI entrypoint for BLOCKING's modular editorial & release toolkit.
 * Single Source of Truth: `src/content/{reports,learn,roasts,briefs,glossary}`.
 */

import { parseArgs } from './editorial/lib/args.mjs';
import { cmdPreflight } from './editorial/commands/preflight.mjs';
import { cmdScaffold } from './editorial/commands/scaffold.mjs';
import { cmdMedia } from './editorial/commands/media.mjs';
import { cmdSyncCatalog } from './editorial/commands/catalog.mjs';
import { cmdContent } from './editorial/commands/content.mjs';
import { cmdInventory } from './editorial/commands/inventory.mjs';
import { cmdSync } from './editorial/commands/sync.mjs';
import { cmdRelease, cmdReleaseNotes } from './editorial/commands/release.mjs';
import { cmdRollback } from './editorial/commands/rollback.mjs';
import { cmdVerify } from './editorial/verifiers/index.mjs';

function printHelp() {
  console.log(`BLOCKING Editorial & Publishing CLI (Single Source of Truth: src/content/)

Commands:
  preflight
  content <report|learn|roast|brief|glossary> <list|get|create|update|delete> [slug|id] [flags]
  report|learn|roast|brief|glossary <list|get|create|update|delete> [slug|id] [flags]
  inventory [--show <slug|id>] [--check "<pitch>"] [--query "<kw>"] [--links] [--type <all|report|learn|roast|brief|glossary>] [--category <substr>] [--track <track>] [--since YYYY-MM-DD] [--orphan] [--sort <field>] [--order <asc|desc>] [--offset <n>] [--limit <n>] [--json]
  scaffold --kind <report|learn|roast|brief> --slug <slug> [...]
  media <source-image-path> --slug <roast-slug> [--quality 88] [--lossless] [--to-jpg] [--out public/images/cartoons]
  sync-catalog [--write]
  sync [--dry-run] [--remote] [--skip-d1] [--skip-media] [--prune] [--skip-prune] [--prune-only] [--force-upload] [--allow-empty-prune] [--force-prune]
  notes [--since <git-ref>] [--tag <release-tag>] [--write] [--json]
  release [--dry-run] [--deploy] [--since <git-ref>] [--tag <release-tag>] [--allow-dirty] [--force] [--force-upload] [--skip-prune] [--skip-http-check] [--notes] [--skip-media] [--skip-tests] [--skip-check] [--check-live] [--remote] [--message "..."] [--json]
  rollback [--tag <release-tag>] [--version <uuid>] [--d1-bookmark <bm>] [--d1-timestamp <iso>] [--restore-d1] [--bypass-deployment-checks] [--skip-http-check] [--force]
  verify [--built] [--api]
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
  'sync-catalog': (_, flags) => cmdSyncCatalog(flags),
  sync: (_, flags) => cmdSync(flags),
  notes: (_, flags) => cmdReleaseNotes(flags),
  release: (_, flags) => cmdRelease(flags),
  rollback: (_, flags) => cmdRollback(flags),
  verify: (_, flags) => cmdVerify(flags),
};

try {
  const { command, positionals, flags } = parseArgs(process.argv.slice(2));
  const handler = COMMANDS[command];
  if (handler) await handler(positionals, flags);
  else printHelp();
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
}
