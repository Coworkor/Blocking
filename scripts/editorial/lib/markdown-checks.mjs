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

export function isPlainProseBacktick(inner) {
  if (!inner || /[<>{}]/.test(inner) || /^0x/i.test(inner)) return false;
  return PLAIN_NUMERIC_BACKTICK_RE.test(inner) || QUOTED_PROSE_BACKTICK_RE.test(inner);
}

export function findExcessiveBacktickNumbers(md) {
  const prose = stripHtmlComments(stripFencedCodeBlocks(md));
  const hits = [];
  for (const m of prose.matchAll(/`([^`\n]+)`/g)) {
    const inner = m[1].trim();
    if (isPlainProseBacktick(inner)) {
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
