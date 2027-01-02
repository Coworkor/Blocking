/**
 * Zero-dependency argv parser supporting `--key value`, `--key=value`,
 * boolean switches (never swallowing following positionals), `-h`, and
 * positional arguments.
 */

const BOOLEAN_FLAGS = new Set([
  'json',
  'dry-run',
  'force',
  'help',
  'raw',
  'with-body',
  'links',
  'orphan',
  'reindex',
  'clean-related',
  'with-media',
  'convert-markers',
  'bidirectional',
  'no-caption-sync',
  'no-catalog-sync',
  'write',
  'remote',
  'skip-d1',
  'skip-media',
  'prune',
  'allow-empty-prune',
  'force-prune',
  'built',
  'api',
  'stdin',
  'deploy',
  'notes',
  'write-notes',
  'check-live',
  'skip-tests',
  'skip-check',
  'allow-dirty',
  'skip-http-check',
  'skip-prune',
  'prune-only',
  'force-upload',
  'restore-d1',
  'bypass-deployment-checks',
]);

export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') continue;
    if (token === '-h') {
      flags.help = true;
      continue;
    }
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const val = token.slice(eqIdx + 1);
        if (BOOLEAN_FLAGS.has(key) && (val === 'true' || val === 'false')) {
          flags[key] = val === 'true';
        } else {
          flags[key] = val;
        }
        continue;
      }
      const key = token.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--') && next !== '-h') {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(token);
    }
  }
  return { command: positionals[0] || 'help', positionals: positionals.slice(1), flags };
}
