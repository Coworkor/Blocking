/**
 * Deterministic Markdown & MDX hygiene helpers.
 * Always strip fenced code blocks before running prose-only syntax checks so
 * native bash `[[ ... ]]`, JSX/TypeScript snippets, or `$VAR` never false-positive.
 */

const ALLOWED_MDX_TAGS = new Set([
  'Term',
  'a',
  'br',
  'code',
  'details',
  'em',
  'hr',
  'img',
  'kbd',
  'mark',
  'pre',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
]);

export function stripFencedCodeBlocks(md) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const openMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (!inFence && openMatch) {
      inFence = true;
      fenceChar = openMatch[1][0];
      fenceLen = openMatch[1].length;
      out.push('');
      continue;
    }
    if (inFence) {
      const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(line)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      out.push('');
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

export function stripInlineCode(text) {
  // Handle single- and multi-backtick inline code spans on a single line
  return text.replace(/(`+)([^\n]*?)\1/g, '');
}

export function stripHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ''));
}

export function hasUnconvertedMarkers(md) {
  const prose = stripInlineCode(stripHtmlComments(stripFencedCodeBlocks(md)));
  return /\[\[[^\]]+\]\]/.test(prose);
}

export function findForbiddenUrls(text) {
  const issues = [];
  if (/\bfile:\/\//i.test(text)) issues.push("Contains forbidden 'file://' URL");
  if (/vertexaisearch\.cloud\.google\.com\/grounding-api-redirect/i.test(text)) {
    issues.push('Contains unresolved Google grounding redirect URL');
  }
  return issues;
}

/**
 * Checks non-code-block MDX prose for syntax patterns that commonly break
 * MDX compilation (bare `<5%`, stray `{expr}`, or unbalanced code fences).
 */
export function findMdxProseHazards(body) {
  const hazards = [];

  // 1. Check balanced fenced blocks
  let fenceCount = 0;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  for (const line of body.split(/\r?\n/)) {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (!inFence && m) {
      inFence = true;
      fenceChar = m[1][0];
      fenceLen = m[1].length;
      fenceCount++;
    } else if (inFence) {
      const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(line)) {
        inFence = false;
        fenceCount++;
      }
    }
  }
  if (inFence || fenceCount % 2 !== 0) {
    hazards.push('Unbalanced fenced code block (``` or ~~~)');
  }

  // 2. Strip fenced code blocks and multi-line HTML comments while preserving line numbers
  const prose = stripHtmlComments(stripFencedCodeBlocks(body));
  const lines = prose.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (/^\s*(import|export)\s+/.test(rawLine)) continue;
    const clean = stripInlineCode(rawLine)
      .replace(/<https?:\/\/[^>]+>/g, '')
      .replace(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^>]*)?\/?>/g, (tag) => {
        const nameMatch = tag.match(/^<\/?([A-Za-z][A-Za-z0-9-]*)/);
        if (nameMatch && ALLOWED_MDX_TAGS.has(nameMatch[1])) return '';
        return tag;
      });

    // Unescaped `<5%`, `<$0.10`, or unknown `<Foo` inside MDX prose
    const ltMatch = clean.match(/<(\d|\$|[A-Za-z][A-Za-z0-9-]*)/);
    if (ltMatch) {
      hazards.push(`Line ${i + 1}: Bare '${ltMatch[0]}' in MDX prose (wrap in backticks)`);
    }

    // Stray `{` or `}` outside code/imports
    if (/[{}]/.test(clean)) {
      hazards.push(`Line ${i + 1}: Unescaped curly brace '{' or '}' in MDX prose (wrap in backticks)`);
    }
  }

  return hazards;
}

/**
 * Checks fields rendered as plain JSX text (`<p>{text}</p>`, `<li>{risk}</li>`)
 * where raw Markdown backticks or **bold** syntax would appear literally on-screen.
 */
export function findPlainJsxMarkdownLeaks(text) {
  if (typeof text !== 'string' || !text) return [];
  const leaks = [];
  if (/`[^`]+`/.test(text)) leaks.push('inline backticks');
  if (/\*\*[^*]+\*\*/.test(text)) leaks.push('raw **bold** markers');
  if (/(^|[\s([{"'])\*([^*\s][^*]*?[^*\s]|[^*\s])\*(?=[\s).,;:!?"'\]]|$)/.test(text)) {
    leaks.push('raw *italic* markers');
  }
  if (/\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)/.test(text)) {
    leaks.push('raw [label](url) markdown link');
  }
  return leaks;
}
