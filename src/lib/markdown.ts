import { parseMarkdownAst, type InlineNode } from './markdown-ast';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineHtml(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return escapeHtml(node.value);
        case 'code':
          return `<code>${escapeHtml(node.value)}</code>`;
        case 'strong':
          return `<strong>${renderInlineHtml(node.children)}</strong>`;
        case 'em':
          return `<em>${renderInlineHtml(node.children)}</em>`;
        case 'link': {
          const attrs = node.external
            ? ` target="_blank" rel="noopener noreferrer ugc"`
            : '';
          return `<a href="${escapeHtml(node.href)}"${attrs}>${renderInlineHtml(node.children)}</a>`;
        }
      }
    })
    .join('');
}

/**
 * Renders untrusted LLM/editorial Markdown into safe SSR HTML using the shared
 * pure-TS AST parser (`src/lib/markdown-ast.ts`). Includes delegated zero-JS
 * copy buttons on fenced code blocks while preserving `.editorial-prose pre`.
 */
export function renderSafeMarkdownHtml(raw: string, headingBaseLevel: 2 | 3 | 4 = 2): string {
  const blocks = parseMarkdownAst(raw, { headingBaseLevel });
  const parts: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'code': {
        const lang = escapeHtml(block.lang || 'text');
        parts.push(
          `<div class="code-fence"><div class="code-fence__bar"><span class="code-fence__lang">${lang}</span><button type="button" data-copy-code="" aria-label="Copy code snippet" class="code-fence__copy">Copy</button><span role="status" data-copy-status="" class="visually-hidden"></span></div><pre><code class="language-${lang}">${escapeHtml(block.code)}</code></pre></div>`
        );
        break;
      }
      case 'hr':
        parts.push('<hr />');
        break;
      case 'heading': {
        const tag = `h${block.level}`;
        parts.push(`<${tag}>${renderInlineHtml(block.children)}</${tag}>`);
        break;
      }
      case 'table': {
        const ths = block.headers
          .map((cell) => `<th scope="col">${renderInlineHtml(cell)}</th>`)
          .join('');
        const trs = block.rows
          .map(
            (row) =>
              `<tr>${row.map((cell) => `<td>${renderInlineHtml(cell)}</td>`).join('')}</tr>`
          )
          .join('');
        parts.push(
          `<div class="overflow-x-auto my-4" tabindex="0"><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
        );
        break;
      }
      case 'blockquote':
        parts.push(`<blockquote>${renderInlineHtml(block.children)}</blockquote>`);
        break;
      case 'list': {
        const tag = block.ordered ? 'ol' : 'ul';
        const items = block.items.map((item) => `<li>${renderInlineHtml(item)}</li>`).join('');
        parts.push(`<${tag}>${items}</${tag}>`);
        break;
      }
      case 'paragraph':
        parts.push(`<p>${renderInlineHtml(block.children)}</p>`);
        break;
    }
  }

  return parts.join('\n');
}
