import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';

async function loadTsModule(entryPoint) {
  const built = await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
  });
  const code = built.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const {
  isSafeMarkdownUrl,
  parseInlineMarkdown,
  parseMarkdownAst,
  sanitizeMarkdownUrl,
} = await loadTsModule('src/lib/markdown-ast.ts');
const { renderSafeMarkdownHtml } = await loadTsModule('src/lib/markdown.ts');

describe('markdown-ast security & semantic invariants', () => {
  it('blocks protocol-relative, backslash, javascript, data, mailto, and control-char URLs', () => {
    const forbidden = [
      '//evil.example/phish',
      '/\\evil.example/phish',
      '\\/evil.example/phish',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'blob:https://blocking.net/123',
      'file:///etc/passwd',
      'mailto:attacker@evil.example',
      'https://good.example\u0000/bad',
      '   javascript:alert(1)',
    ];
    for (const url of forbidden) {
      assert.equal(isSafeMarkdownUrl(url), false, `Expected URL rejected: ${url}`);
    }

    assert.deepEqual(sanitizeMarkdownUrl('/reports/http-402-machine-commerce/'), {
      href: '/reports/http-402-machine-commerce/',
      external: false,
    });
    assert.deepEqual(sanitizeMarkdownUrl('#risks'), { href: '#risks', external: false });
    assert.deepEqual(sanitizeMarkdownUrl('https://eips.ethereum.org/EIPS/eip-7702'), {
      href: 'https://eips.ethereum.org/EIPS/eip-7702',
      external: true,
    });
  });

  it('strips markdown images to prevent tracking pixel IP/referrer leaks', () => {
    const html = renderSafeMarkdownHtml('Look ![leak pixel](https://tracker.evil/x.png?ctx=secret) here.');
    assert.equal(html.includes('<img'), false);
    assert.ok(html.includes('leak pixel'));
  });

  it('escapes raw HTML tags with zero pass-through and zero double-unescaping', () => {
    const html = renderSafeMarkdownHtml('<script>alert("xss")</script> &amp; **bold**');
    assert.equal(html.includes('<script>'), false);
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(html.includes('&amp;amp;'));
    assert.ok(html.includes('<strong>bold</strong>'));
  });

  it('strips Unicode BiDi spoofing characters and null bytes', () => {
    const spoofed = 'Check \u202Etxt.exe\u202C and \u0000clean';
    const blocks = parseMarkdownAst(spoofed);
    const html = renderSafeMarkdownHtml(spoofed);
    assert.equal(html.includes('\u202E'), false);
    assert.equal(html.includes('\u202C'), false);
    assert.equal(html.includes('\u0000'), false);
    assert.equal(blocks[0].type, 'paragraph');
  });

  it('tokenizes inline code BEFORE emphasis and supports formatted link labels', () => {
    const nodes = parseInlineMarkdown('Math `a * b * c` and [**Bold** link](https://blocking.net/reports)');
    assert.equal(nodes[1].type, 'code');
    assert.equal(nodes[1].value, 'a * b * c');
    const linkNode = nodes.find((n) => n.type === 'link');
    assert.ok(linkNode);
    assert.equal(linkNode.external, true);
    assert.equal(linkNode.children[0].type, 'strong');
  });

  it('emits semantic lists, balanced tables, configurable headings, copy buttons, and unclosed fences', () => {
    const md = [
      '## Verdict',
      '',
      '- First risk',
      '- Second risk',
      '',
      '| Metric | Value |',
      '| --- | --- |',
      '| FDV | $100M | Extra ignored? |',
      '| Only one |',
      '',
      '```solidity',
      'function transfer() external {}',
    ].join('\n');

    const html = renderSafeMarkdownHtml(md, 4);
    assert.ok(html.includes('<h4>Verdict</h4>'));
    assert.ok(html.includes('<ul><li>First risk</li><li>Second risk</li></ul>'));
    assert.ok(html.includes('<th scope="col">Metric</th>'));
    assert.ok(html.includes('data-copy-code=""'));
    assert.ok(html.includes('role="status" data-copy-status=""'));

    const blocks = parseMarkdownAst(md, { headingBaseLevel: 4 });
    const codeBlock = blocks.find((b) => b.type === 'code');
    assert.equal(codeBlock?.unclosed, true);
  });

  it('enforces ReDoS size bounds and renders protocol-relative link text safely without anchor', () => {
    const phishHtml = renderSafeMarkdownHtml('[Verify Wallet](//evil.example/phish)');
    assert.equal(phishHtml.includes('<a '), false);
    assert.ok(phishHtml.includes('Verify Wallet'));

    const huge = 'word '.repeat(20_000);
    const blocks = parseMarkdownAst(huge);
    assert.ok(blocks.length >= 1);

    const t1 = performance.now();
    parseMarkdownAst('['.repeat(40_000));
    const dt1 = performance.now() - t1;
    assert.ok(dt1 < 100, `Expected linear-time parse for 40k '[' (got ${dt1.toFixed(1)}ms)`);

    const t2 = performance.now();
    parseMarkdownAst('['.repeat(39_997) + ']()');
    const dt2 = performance.now() - t2;
    assert.ok(dt2 < 100, `Expected linear-time parse for 39,997 '[' + ']()' (got ${dt2.toFixed(1)}ms)`);
  });
});
