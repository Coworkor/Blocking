/**
 * Deterministic Markdown & MDX hygiene helpers.
 * Always strip fenced code blocks before running prose-only syntax checks so
 * native bash `[[ ... ]]`, JSX/TypeScript snippets, or `$VAR` never false-positive.
 */

import { spawnSync } from 'node:child_process';
import esbuild from 'esbuild';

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

/**
 * Finds external Markdown links `[label](https://example.com/)` that point only
 * to a bare root domain instead of a deep primary-source URL, excluding known
 * single-page canonical standards/open-letter roots.
 */
const CANONICAL_ROOT_HOSTS = new Set([
  'cryptography-letter.ai',
  'www.x402.org',
  'x402.org',
  'www.x402scan.com',
  'x402scan.com',
  'erc7579.com',
  'usd.ai',
  'docs.cow.fi',
  'docs.across.to',
  'docs.polymarket.com',
  'docs.arbitrum.foundation',
  'learnbittensor.org',
  'agent.massive.com',
  'ethbench.ai',
]);

export function findRootOnlyExternalLinks(md) {
  const prose = stripInlineCode(stripHtmlComments(stripFencedCodeBlocks(md)));
  const hits = [];
  for (const m of prose.matchAll(/\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/g)) {
    try {
      const u = new URL(m[1]);
      if (CANONICAL_ROOT_HOSTS.has(u.hostname.toLowerCase())) continue;
      if ((u.pathname === '/' || u.pathname === '') && !u.search && !u.hash) {
        hits.push(m[1]);
      }
    } catch {
      // ignore malformed URLs
    }
  }
  return hits;
}

/**
 * Detects `<Term>` components nested inside Markdown links (`[<Term ...>](...)`),
 * which produce invalid nested interactive HTML (`<a><button>...<a>`) and break popovers.
 */
export function findNestedTermLinks(md) {
  const prose = stripInlineCode(stripHtmlComments(stripFencedCodeBlocks(md)));
  const matches = prose.match(/\[[^\]]*<Term\b[^\]]*\]\([^)]+\)/gi);
  return matches || [];
}

/**
 * Finds plain prose numeric/currency/quantity values or quoted multi-word prose
 * wrapped in inline backticks (e.g. `0`, `~99%`, `$10B+`, `~210,000 EVR`,
 * `$30 billion`, `"Code Red"`) outside fenced code blocks. Deliberately ignores
 * MDX-hazard spans (`<`, `>`, `{`, `}`), hex literals (`0x...`), short JSON literals
 * (`"5000"`, `"POST"`), and code/protocol identifiers (`EIP-3009`, `HTTP 402`).
 */
const NUM_UNIT =
  '(?:%|x|B|KB|MB|GB|TB|K|M|T|GW|MW|ms|s|h|d|w|mo|yr|yrs|bits?|¢|million|billion|trillion|EVR|XAH|BTC|ETH|SOL|TAO|USDC|SCR|INJ|GPUs?|notes?|commits?|humans?|attacks?|chapters?|ledgers?|days?|hours?|months?|years?)';
const PLAIN_NUMERIC_BACKTICK_RE = new RegExp(
  `^~?\\$?\\d[\\d.,–-]*(?:\\s*${NUM_UNIT}(?:\\s+${NUM_UNIT})?)?(?:\\/(?:day|hr|mo|yr|sec|s))?\\+?(?:\\s*(?:to|vs\\.?|\\+)\\s*~?\\$?\\d[\\d.,–-]*(?:\\s*${NUM_UNIT}(?:\\s+${NUM_UNIT})?)?(?:\\/(?:day|hr|mo|yr|sec|s))?\\+?)?$`,
  'i'
);
const QUOTED_PROSE_BACKTICK_RE = /^"[A-Za-z][^"]*\s+[^"]+"$/;
const BARE_VERSION_BACKTICK_RE = /^v?\d+\.\d+(?:\.\d+)*\+?$/i;

export function isPlainProseBacktick(inner, { allowAngleBrackets = false } = {}) {
  if (!inner || /[{}]/.test(inner) || /^0x/i.test(inner)) return false;
  if (!allowAngleBrackets && /[<>]/.test(inner)) return false;
  const normalized = allowAngleBrackets ? inner.replace(/^(?:<=|>=|<|>)\s*/, '') : inner;
  return (
    PLAIN_NUMERIC_BACKTICK_RE.test(normalized) ||
    BARE_VERSION_BACKTICK_RE.test(normalized) ||
    QUOTED_PROSE_BACKTICK_RE.test(normalized)
  );
}

export function findExcessiveBacktickNumbers(md, opts = {}) {
  const prose = stripHtmlComments(stripFencedCodeBlocks(md));
  const hits = [];
  for (const m of prose.matchAll(/`([^`\n]+)`/g)) {
    const inner = m[1].trim();
    if (isPlainProseBacktick(inner, opts)) {
      hits.push(inner);
    }
  }
  return hits;
}

/**
 * Estimates realistic reading minutes from technical prose (~210 wpm) plus a
 * bounded allowance for fenced code blocks (0.03 min/line, capped at +6 min).
 */
export function estimateReadingMinutes(md) {
  const codeLines = [...md.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].reduce(
    (sum, m) => sum + (m[1].replace(/\r?\n$/, "").length ? m[1].replace(/\r?\n$/, "").split(/\r?\n/).length : 0),
    0
  );
  const prose = stripHtmlComments(stripFencedCodeBlocks(md))
    .replace(/^\s*(import|export)\s+.*$/gm, '')
    .replace(/<[^>]+>/g, ' ');
  const proseWords = (prose.match(/\b\w+\b/g) || []).length;
  const codeMinutes = Math.min(6, codeLines * 0.03);
  const minutes = Math.max(1, Math.round(proseWords / 210 + codeMinutes));
  return { proseWords, codeLines, minutes };
}

/**
 * Finds exact duplicate URLs or redundant bare root-domain URLs inside a source
 * array when a deeper URL on the same host is already listed (ignoring `www.`
 * and excluding known canonical single-page roots).
 */
export function findRedundantSourceUrls(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return [];
  const issues = [];
  const seen = new Set();
  const hostsWithDeep = new Set();
  const parsedList = [];

  for (const raw of urls) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const trimmed = raw.trim();
    if (seen.has(trimmed)) {
      issues.push(`duplicate URL '${trimmed}'`);
      continue;
    }
    seen.add(trimmed);
    try {
      const u = new URL(trimmed);
      const host = u.hostname.replace(/^www\./i, '').toLowerCase();
      const isRoot = (u.pathname === '/' || u.pathname === '') && !u.search && !u.hash;
      if (!isRoot) hostsWithDeep.add(host);
      parsedList.push({ trimmed, host, rawHost: u.hostname.toLowerCase(), isRoot });
    } catch {
      // ignore malformed URLs
    }
  }

  for (const entry of parsedList) {
    if (
      entry.isRoot &&
      hostsWithDeep.has(entry.host) &&
      !CANONICAL_ROOT_HOSTS.has(entry.rawHost) &&
      !CANONICAL_ROOT_HOSTS.has(entry.host)
    ) {
      issues.push(`redundant root URL '${entry.trimmed}' already covered by deeper URL on same host`);
    }
  }

  return issues;
}

/**
 * Counts internal cross-links to other site articles (`/reports/`, `/learn/`,
 * `/briefs/`, `/signals/`), excluding `/glossary/` term links.
 */
export function countInternalArticleLinks(md) {
  const prose = stripInlineCode(stripHtmlComments(stripFencedCodeBlocks(md)));
  const matches = prose.match(/\[[^\]]+\]\(\/(?:reports|learn|briefs|signals)\/[^)\s]+\)/g);
  return matches ? matches.length : 0;
}

const ESBUILD_FENCE_LOADERS = {
  js: 'js',
  javascript: 'js',
  mjs: 'js',
  cjs: 'js',
  jsx: 'jsx',
  ts: 'ts',
  typescript: 'ts',
  mts: 'ts',
  cts: 'ts',
  tsx: 'tsx',
};

const SHELL_FENCE_BINS = {
  sh: 'sh',
  shell: 'sh',
  bash: 'bash',
  zsh: 'zsh',
};

/**
 * Extracts fenced code blocks (` ``` ` or `~~~`) with 1-based opening line numbers.
 */
export function extractFencedCodeBlocks(md) {
  const lines = md.split(/\r?\n/);
  const blocks = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let lang = '';
  let startLine = 0;
  let buf = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const openMatch = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (!inFence && openMatch) {
      inFence = true;
      fenceChar = openMatch[1][0];
      fenceLen = openMatch[1].length;
      lang = openMatch[2].trim().split(/\s+/)[0].toLowerCase();
      startLine = i + 1;
      buf = [];
      continue;
    }
    if (inFence) {
      const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(line)) {
        blocks.push({ lang, startLine, code: buf.join('\n') });
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
        lang = '';
        buf = [];
        continue;
      }
      buf.push(line);
    }
  }
  return blocks;
}

function validateSolidityFence(code) {
  const seenImports = new Set();
  for (const m of code.matchAll(/^\s*(import\s+[^;\n]+;)/gm)) {
    const norm = m[1].replace(/\s+/g, ' ').trim();
    if (seenImports.has(norm)) {
      return `Duplicate Solidity import '${norm}'`;
    }
    seenImports.add(norm);
  }

  // Strip comments and string literals while checking bracket balance
  const stack = [];
  const pairs = { '{': '}', '(': ')', '[': ']' };
  const closers = new Set(['}', ')', ']']);
  let stripped = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i++;
      if (i >= code.length) return 'Unclosed Solidity block comment (/* ... */)';
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < code.length && code[i] !== quote) {
        if (code[i] === '\\') i += 2;
        else if (code[i] === '\n') return `Unclosed Solidity string literal (${quote})`;
        else i++;
      }
      if (i >= code.length) return `Unclosed Solidity string literal (${quote})`;
      i++;
      stripped += '""';
      continue;
    }
    stripped += ch;
    if (pairs[ch]) {
      stack.push(pairs[ch]);
    } else if (closers.has(ch)) {
      const expected = stack.pop();
      if (expected !== ch) {
        return `Mismatched Solidity delimiter '${ch}' (expected '${expected || 'none'}')`;
      }
    }
    i++;
  }
  if (stack.length > 0) {
    return `Unclosed Solidity delimiter (expected '${stack[stack.length - 1]}')`;
  }
  if (/\b(?:contract|interface|library)\s+[A-Za-z_]/.test(stripped) && !/\bpragma\s+solidity\b/.test(stripped)) {
    return "Solidity definition missing 'pragma solidity' declaration";
  }
  if (
    /\bcontract\s+[A-Za-z0-9_]+\s+is\s+[^{]*\bIACPHook\b/.test(stripped) &&
    !/\bfunction\s+supportsInterface\s*\(/.test(stripped)
  ) {
    return "ERC-8183 IACPHook implementation missing ERC-165 'supportsInterface(bytes4)'";
  }
  return null;
}

/**
 * Deterministically syntax-checks fenced code blocks inside MDX/Markdown bodies
 * without executing user code:
 * - JS/TS/JSX/TSX via esbuild.transformSync (catches duplicate imports & syntax errors)
 * - JSON via JSON.parse
 * - POSIX sh/bash/zsh via `<shell> -n` parse-only mode
 * - Python via `python3` `ast.parse`
 * - Solidity via structural delimiter, pragma, duplicate-import & ERC-165 hook checks
 */
export function findFencedCodeSyntaxErrors(md) {
  const blocks = extractFencedCodeBlocks(md);
  const errors = [];

  for (const block of blocks) {
    const { lang, startLine, code } = block;
    if (!lang || !code.trim()) continue;

    if (Object.hasOwn(ESBUILD_FENCE_LOADERS, lang)) {
      try {
        esbuild.transformSync(code, {
          loader: ESBUILD_FENCE_LOADERS[lang],
          format: 'esm',
          target: 'esnext',
          logLevel: 'silent',
        });
      } catch (err) {
        const first = err?.errors?.[0];
        const errLine = first?.location?.line ? startLine + first.location.line : startLine;
        const msg = first?.text || err.message;
        errors.push(`Line ${errLine} (\`\`\`${lang}): ${msg}`);
      }
      continue;
    }

    if (lang === 'json') {
      try {
        JSON.parse(code);
      } catch (err) {
        errors.push(`Line ${startLine} (\`\`\`json): ${err.message}`);
      }
      continue;
    }

    if (Object.hasOwn(SHELL_FENCE_BINS, lang)) {
      const bin = SHELL_FENCE_BINS[lang];
      const res = spawnSync(bin, ['-n'], { input: code, encoding: 'utf8' });
      if (!res.error && res.status !== 0) {
        const detail = (res.stderr || res.stdout || 'shell syntax check failed').trim().split(/\r?\n/)[0];
        errors.push(`Line ${startLine} (\`\`\`${lang}): ${detail}`);
      }
      continue;
    }

    if (lang === 'py' || lang === 'python' || lang === 'python3') {
      const res = spawnSync('python3', ['-c', 'import ast, sys; ast.parse(sys.stdin.read())'], {
        input: code,
        encoding: 'utf8',
      });
      if (!res.error && res.status !== 0) {
        const lines = (res.stderr || '').trim().split(/\r?\n/);
        const detail = lines[lines.length - 1] || 'Python syntax check failed';
        errors.push(`Line ${startLine} (\`\`\`${lang}): ${detail}`);
      }
      continue;
    }

    if (lang === 'sol' || lang === 'solidity') {
      const solErr = validateSolidityFence(code);
      if (solErr) {
        errors.push(`Line ${startLine} (\`\`\`${lang}): ${solErr}`);
      }
    }
  }

  return errors;
}
