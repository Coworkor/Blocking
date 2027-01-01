/**
 * Unified pure-TS Markdown AST parser shared across Cloudflare Workers SSR
 * (`src/lib/markdown.ts`) and browser React islands (`RichMarkdown.tsx`).
 *
 * Enforces all 9 security & semantic invariants:
 * 1. Strict URL sanitizer: rejects control chars, protocol-relative (`//`, `/\`, `\/`),
 *    `javascript:`, `data:`, `vbscript:`, `blob:`, `file:`, `mailto:`.
 * 2. Blocks Markdown images (`![alt](url)`) -> renders plain alt text only.
 * 3. Zero raw HTML pass-through (literal text nodes escaped by serializers).
 * 4. Zero HTML entity double-unescaping.
 * 5. Linear-time scanning with strict input/table size caps (ReDoS safe).
 * 6. Strips Unicode BiDi spoofing control characters.
 * 7. Tokenizes inline ``code`` BEFORE emphasis & links.
 * 8. Emits semantic heading offsets, `ul`/`ol`, and balanced tables.
 * 9. Gracefully renders unclosed streaming fenced code blocks.
 */

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'link'; href: string; external: boolean; children: InlineNode[] };

export type BlockNode =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'code'; lang: string; code: string; unclosed?: boolean }
  | { type: 'list'; ordered: boolean; items: InlineNode[][] }
  | { type: 'blockquote'; children: InlineNode[] }
  | { type: 'hr' }
  | { type: 'table'; headers: InlineNode[][]; rows: InlineNode[][][] };

export interface ParseMarkdownOptions {
  headingBaseLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  maxChars?: number;
  maxLines?: number;
  maxTableCols?: number;
  maxTableRows?: number;
}

const DEFAULT_MAX_CHARS = 40_000;
const DEFAULT_MAX_LINES = 800;
const DEFAULT_MAX_TABLE_COLS = 12;
const DEFAULT_MAX_TABLE_ROWS = 100;

const BIDI_AND_NULL_RE = /[\u0000\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CTRL_CHAR_RE = /[\u0000-\u001F\u007F]/;
const RELATIVE_SAFE_RE = /^\/(?!\/|\\)[^\s"'<>\\]*$/;

export function stripUnsafeControls(input: string): string {
  return String(input || '').replace(BIDI_AND_NULL_RE, '');
}

export function sanitizeMarkdownUrl(raw: string): { href: string; external: boolean } | null {
  const original = String(raw || '');
  if (!original || CTRL_CHAR_RE.test(original)) return null;
  const trimmed = stripUnsafeControls(original).trim();
  if (!trimmed || CTRL_CHAR_RE.test(trimmed)) return null;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.startsWith('\\/')) {
    return null;
  }
  if (RELATIVE_SAFE_RE.test(trimmed)) {
    return { href: trimmed, external: false };
  }
  if (trimmed.startsWith('#') && /^#[a-zA-Z0-9._:-]+$/.test(trimmed)) {
    return { href: trimmed, external: false };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { href: parsed.toString(), external: true };
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafeMarkdownUrl(raw: string): boolean {
  return sanitizeMarkdownUrl(raw) !== null;
}

function parseEmphasisAndText(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let i = 0;
  let plain = '';

  const flushPlain = () => {
    if (plain) {
      nodes.push({ type: 'text', value: plain });
      plain = '';
    }
  };

  while (i < text.length) {
    // Strong: **...**
    if (text[i] === '*' && text[i + 1] === '*') {
      const end = text.indexOf('**', i + 2);
      if (end > i + 2) {
        flushPlain();
        nodes.push({ type: 'strong', children: parseEmphasisAndText(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    // Emphasis: *...*
    if (text[i] === '*' && text[i + 1] !== '*') {
      const end = text.indexOf('*', i + 1);
      if (end > i + 1 && text[i + 1] !== ' ' && text[end - 1] !== ' ') {
        flushPlain();
        nodes.push({ type: 'em', children: parseEmphasisAndText(text.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    plain += text[i];
    i++;
  }

  flushPlain();
  return nodes;
}

/**
 * Linear-time balanced-paren inline parser.
 * Priority: inline `code` -> images `![alt](url)` (plain text) -> links `[label](url)` -> emphasis/text.
 */
function parseInlineMarkdownInternal(raw: string): InlineNode[] {
  const text = stripUnsafeControls(raw);
  const nodes: InlineNode[] = [];
  let i = 0;
  let buffer = '';
  // Fast linear-time sentinels: avoid O(n^2) lookahead on runs of unmatched `[`
  const lastCloseBracket = text.lastIndexOf(']');
  const lastCloseParen = text.lastIndexOf(')');
  let nextCloseBracket = text.indexOf(']');

  const flushBuffer = () => {
    if (buffer) {
      nodes.push(...parseEmphasisAndText(buffer));
      buffer = '';
    }
  };

  while (i < text.length) {
    // 1. Inline code FIRST so asterisks/brackets inside code stay verbatim
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i) {
        flushBuffer();
        nodes.push({ type: 'code', value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // 2. Markdown image ![alt](url) -> block tracking pixels; emit alt text only
    if (text[i] === '!' && text[i + 1] === '[' && i < lastCloseBracket && i < lastCloseParen) {
      if (nextCloseBracket <= i) nextCloseBracket = text.indexOf(']', i + 1);
      if (
        nextCloseBracket !== -1 &&
        nextCloseBracket - i <= MAX_BRACKET_LOOKAHEAD &&
        text[nextCloseBracket + 1] === '('
      ) {
        const closeParen = findClosingParen(text, nextCloseBracket + 1);
        if (closeParen !== -1) {
          flushBuffer();
          const alt = text.slice(i + 2, nextCloseBracket).trim();
          if (alt) nodes.push({ type: 'text', value: alt });
          i = closeParen + 1;
          continue;
        }
      }
    }

    // 3. Markdown link [label](url) with O(1) cursor check + bounded lookahead
    if (text[i] === '[' && i < lastCloseBracket && i < lastCloseParen) {
      if (nextCloseBracket <= i) nextCloseBracket = text.indexOf(']', i + 1);
      if (nextCloseBracket !== -1 && nextCloseBracket - i <= MAX_BRACKET_LOOKAHEAD) {
        const closeBracket = findClosingBracket(text, i);
        if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
          const closeParen = findClosingParen(text, closeBracket + 1);
          if (closeParen !== -1) {
            const labelRaw = text.slice(i + 1, closeBracket);
            const urlRaw = text.slice(closeBracket + 2, closeParen);
            const safe = sanitizeMarkdownUrl(urlRaw);
            flushBuffer();
            const labelChildren = parseInlineNoLinks(labelRaw);
            if (safe) {
              nodes.push({
                type: 'link',
                href: safe.href,
                external: safe.external,
                children: labelChildren,
              });
            } else {
              nodes.push(...labelChildren);
            }
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    buffer += text[i];
    i++;
  }

  flushBuffer();
  return nodes;
}

export function parseInlineMarkdown(raw: string): InlineNode[] {
  return parseInlineMarkdownInternal(raw);
}

function parseInlineNoLinks(raw: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let i = 0;
  let buffer = '';
  const flush = () => {
    if (buffer) {
      nodes.push(...parseEmphasisAndText(buffer));
      buffer = '';
    }
  };
  while (i < raw.length) {
    if (raw[i] === '`') {
      const end = raw.indexOf('`', i + 1);
      if (end > i) {
        flush();
        nodes.push({ type: 'code', value: raw.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    buffer += raw[i];
    i++;
  }
  flush();
  return nodes;
}

const MAX_BRACKET_LOOKAHEAD = 512;
const MAX_PAREN_LOOKAHEAD = 2048;

function findClosingBracket(text: string, openIdx: number): number {
  const limit = Math.min(text.length, openIdx + MAX_BRACKET_LOOKAHEAD);
  let depth = 0;
  for (let i = openIdx; i < limit; i++) {
    if (text[i] === '\n') return -1;
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end !== -1 && end < limit) {
        i = end;
        continue;
      }
    }
    if (text[i] === '[') depth++;
    else if (text[i] === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findClosingParen(text: string, openIdx: number): number {
  const limit = Math.min(text.length, openIdx + MAX_PAREN_LOOKAHEAD);
  let depth = 0;
  for (let i = openIdx; i < limit; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') {
      depth--;
      if (depth === 0) return i;
    } else if (text[i] === '\n') {
      return -1;
    }
  }
  return -1;
}

function splitTableCells(line: string, maxCols: number): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
      if (cells.length >= maxCols - 1) {
        cur = trimmed.slice(i + 1).replace(/\|/g, ' ');
        break;
      }
      continue;
    }
    cur += trimmed[i];
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  return /^\|?[\s:|-]+\|?$/.test(line.trim()) && line.includes('-');
}

function clampHeading(level: number): 1 | 2 | 3 | 4 | 5 | 6 {
  if (level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  if (level === 4) return 4;
  if (level === 5) return 5;
  return 6;
}

export function parseMarkdownAst(rawInput: string, opts: ParseMarkdownOptions = {}): BlockNode[] {
  const maxChars = opts.maxChars ?? DEFAULT_MAX_CHARS;
  const maxLines = opts.maxLines ?? DEFAULT_MAX_LINES;
  const maxCols = opts.maxTableCols ?? DEFAULT_MAX_TABLE_COLS;
  const maxRows = opts.maxTableRows ?? DEFAULT_MAX_TABLE_ROWS;
  const baseLevel = opts.headingBaseLevel ?? 2;

  const cleaned = stripUnsafeControls(rawInput).slice(0, maxChars);
  const lines = cleaned.split(/\r?\n/).slice(0, maxLines);
  const blocks: BlockNode[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block (``` or ~~~) — handles unclosed streaming fences gracefully
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})([a-zA-Z0-9_+-]*)/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      const lang = (fenceMatch[2] || '').toLowerCase();
      const codeLines: string[] = [];
      let closed = false;
      i++;
      while (i < lines.length) {
        const curTrim = lines[i].trim();
        if (
          curTrim.length >= 3 &&
          curTrim[0] === marker &&
          new RegExp(`^\\${marker}{3,}\\s*$`).test(curTrim)
        ) {
          closed = true;
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: 'code', lang, code: codeLines.join('\n'), ...(closed ? {} : { unclosed: true }) });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const depth = headingMatch[1].length;
      const mapped = clampHeading(baseLevel + Math.max(0, depth - 2));
      blocks.push({ type: 'heading', level: mapped, children: parseInlineMarkdown(headingMatch[2].trim()) });
      i++;
      continue;
    }

    // Markdown table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const rawHeaders = splitTableCells(trimmed, maxCols);
      const colCount = rawHeaders.length;
      const headers = rawHeaders.map((h) => parseInlineMarkdown(h));
      i += 2;
      const rows: InlineNode[][][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && rows.length < maxRows) {
        const cells = splitTableCells(lines[i], maxCols);
        while (cells.length < colCount) cells.push('');
        rows.push(cells.slice(0, colCount).map((c) => parseInlineMarkdown(c)));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', children: parseInlineMarkdown(quoteLines.join(' ')) });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^[-*+]\s+/, '')));
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^\d+\.\s+/, '')));
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^(`{3,}|~{3,})/.test(cur) ||
        /^#{1,4}\s+/.test(cur) ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        cur.startsWith('>') ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', children: parseInlineMarkdown(paraLines.join(' ')) });
    } else {
      blocks.push({ type: 'paragraph', children: parseInlineMarkdown(trimmed) });
      i++;
    }
  }

  return blocks;
}
