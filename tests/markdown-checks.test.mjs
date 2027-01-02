import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countInternalArticleLinks,
  estimateReadingMinutes,
  findExcessiveBacktickNumbers,
  findFencedCodeSyntaxErrors,
  findForbiddenUrls,
  findMdxProseHazards,
  findNestedTermLinks,
  findPlainJsxMarkdownLeaks,
  findRedundantSourceUrls,
  findRootOnlyExternalLinks,
  hasUnconvertedMarkers,
  stripInlineCode,
} from '../scripts/editorial/lib/markdown-checks.mjs';

describe('markdown-checks', () => {
  it('strips single- and multi-backtick inline code spans', () => {
    assert.equal(stripInlineCode('Use `x` and `` `<5%` `` safely.'), 'Use  and  safely.');
  });

  it('ignores bash [[ ... ]] inside fenced blocks and markers in multi-line HTML comments', () => {
    const md = [
      '```bash',
      'if [[ "$CODE" == 0xef0100* ]]; then echo ok; fi',
      '```',
      '<!--',
      '[[ignored-marker|ignored]]',
      '-->',
      'Clean prose.',
    ].join('\n');
    assert.equal(hasUnconvertedMarkers(md), false);
    assert.equal(hasUnconvertedMarkers('Prose with [[http-402|HTTP 402]] marker.'), true);
  });

  it('flags MDX prose hazards outside code fences and comments', () => {
    assert.equal(
      findMdxProseHazards('<!--\n<notjsx>\n{notexpr}\n-->\nSafe ``<5%`` and <Term id="x">X</Term>').length,
      0
    );
    assert.ok(findMdxProseHazards('Bare **<5%** in prose').length > 0);
    assert.ok(findMdxProseHazards('Unescaped {expr} in prose').length > 0);
    assert.ok(findMdxProseHazards('```ts\nconst x = 1;\n').some((h) => h.includes('Unbalanced')));
  });

  it('catches plain-JSX markdown leaks without flagging multiplication', () => {
    assert.equal(findPlainJsxMarkdownLeaks('Compute 2 * 3 = 6 in plain text.').length, 0);
    const leaks = findPlainJsxMarkdownLeaks('See *Doe*, **bold**, `code`, and [link](https://example.com).');
    assert.equal(leaks.length, 4);
  });

  it('rejects forbidden URLs', () => {
    assert.equal(findForbiddenUrls('See file:///tmp/secret').length, 1);
    assert.equal(
      findForbiddenUrls('https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc').length,
      1
    );
    assert.equal(findForbiddenUrls('https://blocking.net/reports/').length, 0);
  });

  it('detects root-domain-only external links while allowing canonical single-page roots and deep links', () => {
    const md =
      'See [Home](https://metr.org/), [Letter](https://cryptography-letter.ai/), [x402](https://www.x402.org/), and [Spec](https://csrc.nist.gov/pubs/fips/204/final).';
    assert.deepEqual(findRootOnlyExternalLinks(md), ['https://metr.org/']);
  });

  it('flags nested <Term> inside Markdown links while allowing separated citations', () => {
    assert.equal(
      findNestedTermLinks('[<Term id="erc-7683">ERC-7683</Term>](https://eips.ethereum.org/EIPS/eip-7683)').length,
      1
    );
    assert.equal(
      findNestedTermLinks('<Term id="erc-7683">ERC-7683</Term> ([EIP-7683](https://eips.ethereum.org/EIPS/eip-7683))').length,
      0
    );
  });

  it('flags plain numeric, unit-quantity, version, and quoted-prose backticks while preserving code tokens', () => {
    const md =
      'We saw `0` breaks, `~99%` yes, `$10B+`, `~210,000 EVR`, `$30 billion`, `"Code Red"`, `v1.145.3+`, `5.4`, but keep `<5%`, `>$500M`, `0x5c975abb`, `EIP-3009`, and `"5000"`.';
    assert.deepEqual(findExcessiveBacktickNumbers(md), [
      '0',
      '~99%',
      '$10B+',
      '~210,000 EVR',
      '$30 billion',
      '"Code Red"',
      'v1.145.3+',
      '5.4',
    ]);
    // Non-MDX Brief summaryMd opts into flagging wrapped plain comparisons like `<5%` / `>$500M`
    assert.deepEqual(
      findExcessiveBacktickNumbers('Caps `<0.2%`, `>$500M`, `<24h`, keep `0xdead` and `EIP-3009`.', {
        allowAngleBrackets: true,
      }),
      ['<0.2%', '>$500M', '<24h']
    );
  });

  it('estimates reading time from prose words and code lines', () => {
    const prose = Array.from({ length: 630 }, () => 'word').join(' ');
    const md = `${prose}\n\`\`\`ts\n${Array.from({ length: 100 }, () => 'const x = 1;').join('\n')}\n\`\`\`\n`;
    const est = estimateReadingMinutes(md);
    assert.equal(est.proseWords, 630);
    assert.equal(est.codeLines, 100);
    assert.equal(est.minutes, 6);
  });

  it('counts internal article cross-links excluding glossary links', () => {
    const md = 'Read [Report](/reports/http-402-machine-commerce/) and [Term](/glossary/#http-402).';
    assert.equal(countInternalArticleLinks(md), 1);
  });

  it('flags duplicate and redundant same-host root URLs in sourceXUrls', () => {
    assert.deepEqual(
      findRedundantSourceUrls(['https://forum.scroll.io/t/proposal/832', 'https://forum.scroll.io/']),
      ["redundant root URL 'https://forum.scroll.io/' already covered by deeper URL on same host"]
    );
    assert.deepEqual(findRedundantSourceUrls(['https://evernode.org/', 'https://evernode.org/']), [
      "duplicate URL 'https://evernode.org/'",
    ]);
    assert.deepEqual(
      findRedundantSourceUrls(['https://www.x402.org/', 'https://github.com/coinbase/x402']),
      []
    );
    assert.deepEqual(
      findRedundantSourceUrls(['https://evernode.org/', 'https://www.chainalysis.com/']),
      []
    );
  });

  it('syntax-checks fenced JS/TS, JSON, sh/bash, Python, and Solidity blocks without executing code', () => {
    const validMd = [
      '```javascript',
      'import { pathToFileURL } from "node:url";',
      'export const ok = (x) => pathToFileURL(String(x)).href;',
      '```',
      '```typescript',
      'import { type Address } from "viem";',
      'export const addr: Address = "0x0000000000000000000000000000000000000001";',
      '```',
      '```json',
      '{"ok": true, "count": 3}',
      '```',
      '```sh',
      'if [ -n "$HOME" ]; then echo ok; fi',
      '```',
      '```bash',
      'if [[ "$CODE" == 0x* ]]; then echo ok; fi',
      '```',
      '```python',
      'def check(x: int) -> bool:',
      '    return x > 0',
      '```',
      '```solidity',
      'pragma solidity ^0.8.24;',
      'contract ValidHook is IACPHook {',
      '    function supportsInterface(bytes4 id) external pure returns (bool) { return id != bytes4(0); }',
      '}',
      '```',
    ].join('\n');
    assert.deepEqual(findFencedCodeSyntaxErrors(validMd), []);

    // Catches duplicate ES module import (e.g. repeated pathToFileURL)
    const dupImportMd = [
      '```javascript',
      'import { pathToFileURL } from "node:url";',
      'import { pathToFileURL } from "node:url";',
      '```',
    ].join('\n');
    assert.equal(findFencedCodeSyntaxErrors(dupImportMd).length, 1);

    // Catches malformed JSON, unclosed POSIX sh, broken Python, and IACPHook missing supportsInterface
    const brokenMd = [
      '```json',
      '{"trailing": 1,}',
      '```',
      '```sh',
      'if [ -z "$X" ]; then echo missing_fi',
      '```',
      '```python',
      'def broken(:',
      '    pass',
      '```',
      '```solidity',
      'pragma solidity ^0.8.24;',
      'contract BrokenHook is IACPHook {',
      '    function beforeAction(uint256, bytes4, bytes calldata) external {}',
      '}',
      '```',
    ].join('\n');
    const errs = findFencedCodeSyntaxErrors(brokenMd);
    assert.equal(errs.length, 4);
    assert.ok(errs.some((e) => e.includes('```json')));
    assert.ok(errs.some((e) => e.includes('```sh')));
    assert.ok(errs.some((e) => e.includes('```python')));
    assert.ok(errs.some((e) => e.includes('supportsInterface')));
  });
});
