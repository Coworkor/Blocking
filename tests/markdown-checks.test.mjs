import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  findForbiddenUrls,
  findMdxProseHazards,
  findPlainJsxMarkdownLeaks,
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
});
