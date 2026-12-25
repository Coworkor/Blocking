import { execFileSync, spawnSync } from 'node:child_process';
import { ROOT } from './config.mjs';

function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(buf), 0, 0, ms);
}

export function runCf(cfArgs, { quiet = false } = {}) {
  try {
    return execFileSync('pnpm', ['exec', 'cf', ...cfArgs], {
      cwd: ROOT,
      stdio: 'pipe',
      encoding: 'utf8',
    });
  } catch (err) {
    if (!quiet) {
      if (err.stdout) process.stdout.write(err.stdout);
      if (err.stderr) process.stderr.write(err.stderr);
    }
    throw err;
  }
}

/**
 * Resilient `cf` runner with exponential backoff for transient network/fetch
 * failures during remote R2 uploads or D1 queries.
 */
export function runCfWithRetry(cfArgs, { retries = 3, baseDelayMs = 1500, label = '' } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return runCf(cfArgs, { quiet: attempt < retries });
    } catch (err) {
      lastErr = err;
      const msg = `${err.stderr || ''}\n${err.message || ''}`;
      const isTransient = /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EPIPE|UND_ERR_|429|502|503|504|rate limit/i.test(msg);
      if (!isTransient || attempt === retries) {
        if (attempt < retries) {
          if (err.stdout) process.stdout.write(err.stdout);
          if (err.stderr) process.stderr.write(err.stderr);
        }
        throw err;
      }
      const waitMs = baseDelayMs * 2 ** (attempt - 1);
      console.warn(
        `[retry ${attempt}/${retries}] Transient cf failure${label ? ` (${label})` : ''}; retrying in ${waitMs}ms...`
      );
      sleepSync(waitMs);
    }
  }
  throw lastErr;
}

export function extractJsonFromOutput(stdout) {
  // Strip ANSI CSI and OSC sequences emitted by `cf` spinners (e.g. `Loading [0s]`)
  const clean = String(stdout || '')
    .replace(/\x1B\][^\x07\x1B]*(?:\x07|\x1B\\)/g, '')
    .replace(/\x1B\[[0-9;?]*[ -/]*[@-~]/g, '');
  const lines = clean.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trimStart();
    if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) continue;
    const candidate = lines.slice(i).join('\n').trim();
    const closer = trimmed.startsWith('[') ? ']' : '}';
    const end = candidate.lastIndexOf(closer);
    if (end === -1) continue;
    try {
      return JSON.parse(candidate.slice(0, end + 1));
    } catch {
      // keep scanning subsequent lines
    }
  }
  return null;
}

export function checkCfAuth() {
  const whoami = spawnSync('pnpm', ['exec', 'cf', 'auth', 'whoami'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const parsed = extractJsonFromOutput(whoami.stdout);
  return {
    authenticated: Boolean(parsed?.authenticated),
    email: parsed?.email || null,
  };
}
