import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { parseMarkdownAst, type InlineNode } from '../../lib/markdown-ast';

function renderInlineNodes(nodes: InlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <span key={key}>{node.value}</span>;
      case 'code':
        return (
          <code
            key={key}
            className="px-1.5 py-0.5 rounded-[2px] bg-sunken border border-grid font-mono text-[11px] text-[#e4e4e7]"
          >
            {node.value}
          </code>
        );
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-white">
            {renderInlineNodes(node.children, key)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic text-[#e4e4e7]">
            {renderInlineNodes(node.children, key)}
          </em>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            {...(node.external ? { target: '_blank', rel: 'noopener noreferrer ugc' } : {})}
            className="text-[#c4b5fd] underline decoration-[#c4b5fd]/50 hover:text-white transition-colors"
          >
            {renderInlineNodes(node.children, key)}
          </a>
        );
    }
  });
}

function CodeFenceBlock({ lang, code }: { lang: string; code: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    try {
      await navigator.clipboard.writeText(code);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
    timerRef.current = window.setTimeout(() => setStatus('idle'), 1800);
  };

  return (
    <div className="my-2.5 rounded-[2px] border border-grid bg-[#0b0d12] overflow-hidden shadow-[0_12px_28px_-16px_rgba(0,0,0,0.55)]">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/10 bg-[#12151d]">
        <span className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
          <span className="inline-block size-1.5 bg-brand shrink-0" aria-hidden="true" />
          <span>{lang || 'code'}</span>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label={`Copy ${lang || 'code'} snippet`}
            className="inline-flex items-center gap-1 min-h-[26px] px-2 rounded-[2px] border border-control bg-white/[0.03] hover:bg-white/10 font-mono text-[10px] text-zinc-200 cursor-pointer transition-colors"
          >
            {status === 'copied' ? (
              <Check className="size-3 text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="size-3" aria-hidden="true" />
            )}
            <span>{status === 'copied' ? 'Copied' : status === 'failed' ? 'Failed' : 'Copy'}</span>
          </button>
          <span role="status" className="visually-hidden">
            {status === 'copied' ? 'Code copied to clipboard' : status === 'failed' ? 'Copy failed' : ''}
          </span>
        </div>
      </div>
      <pre className="p-3 overflow-x-auto font-mono text-[11px] leading-relaxed text-[#e6edf3]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Renders untrusted LLM Markdown safely in React over the shared `markdown-ast.ts` parser.
 * Zero `dangerouslySetInnerHTML`, semantic lists, balanced tables, memoized AST.
 */
export default function RichMarkdown({ content }: { content: string }) {
  const blocks = useMemo(
    () => parseMarkdownAst(content, { headingBaseLevel: 4 }),
    [content]
  );

  return (
    <div className="space-y-2.5 text-[13px] leading-relaxed text-[#d4d4d8]">
      {blocks.map((block, idx) => {
        const key = `b-${idx}`;
        switch (block.type) {
          case 'code':
            return <CodeFenceBlock key={key} lang={block.lang} code={block.code} />;
          case 'hr':
            return <hr key={key} className="border-white/10 my-2" />;
          case 'heading': {
            const cls =
              block.level <= 4
                ? 'font-sans font-bold text-sm text-white pt-1.5 tracking-tight'
                : 'font-mono text-[11px] uppercase tracking-wider text-[#38bdf8] font-semibold pt-1';
            const Tag = `h${block.level}` as 'h4' | 'h5' | 'h6';
            return (
              <Tag key={key} className={cls}>
                {renderInlineNodes(block.children, key)}
              </Tag>
            );
          }
          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="border-s-2 border-[#a78bfa] ps-3 py-0.5 text-zinc-300 italic"
              >
                {renderInlineNodes(block.children, key)}
              </blockquote>
            );
          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul';
            return (
              <ListTag
                key={key}
                className={`${block.ordered ? 'list-decimal' : 'list-disc'} ps-5 space-y-1 text-zinc-200`}
              >
                {block.items.map((item, j) => (
                  <li key={`${key}-${j}`}>{renderInlineNodes(item, `${key}-${j}`)}</li>
                ))}
              </ListTag>
            );
          }
          case 'table':
            return (
              <div
                key={key}
                className="overflow-x-auto my-2 rounded-[2px] border border-grid bg-[#0b0d12]"
                tabIndex={0}
              >
                <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                  <thead className="bg-white/[0.06] border-b border-white/15 sticky top-0">
                    <tr>
                      {block.headers.map((h, j) => (
                        <th key={`${key}-h-${j}`} scope="col" className="px-2.5 py-2 text-white font-semibold whitespace-nowrap">
                          {renderInlineNodes(h, `${key}-h-${j}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {block.rows.map((row, ri) => (
                      <tr key={`${key}-r-${ri}`}>
                        {row.map((cell, ci) => (
                          <td key={`${key}-r-${ri}-c-${ci}`} className="px-2.5 py-1.5 text-zinc-300 align-top">
                            {renderInlineNodes(cell, `${key}-r-${ri}-c-${ci}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'paragraph':
            return <p key={key}>{renderInlineNodes(block.children, key)}</p>;
        }
      })}
    </div>
  );
}
