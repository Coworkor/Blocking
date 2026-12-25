import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractJsonFromOutput } from '../scripts/editorial/lib/cf-exec.mjs';

describe('cf-exec extractJsonFromOutput', () => {
  it('strips ANSI CSI and OSC spinner noise before JSON arrays', () => {
    const noisy = '\x1B]0;cf task\x07\x1B[32mLoading [0s] Loading [1s]\x1B[0m\n[\n  {"ok": true}\n]\n';
    assert.deepEqual(extractJsonFromOutput(noisy), [{ ok: true }]);
  });

  it('parses JSON objects and returns null for non-JSON output', () => {
    assert.deepEqual(extractJsonFromOutput('Header line\n{"authenticated": true}\n'), { authenticated: true });
    assert.equal(extractJsonFromOutput('no json here'), null);
  });
});
