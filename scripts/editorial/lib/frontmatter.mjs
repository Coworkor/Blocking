/**
 * Pure MDX YAML frontmatter serializer, manuscript marker converter, and
 * zero-eval `src/lib/roast-caption.ts` parser/updater.
 */

import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.mjs';
import { stripFencedCodeBlocks } from './markdown-checks.mjs';

export const DEFAULT_ROAST_CAPTION_PATH = path.join(ROOT, 'src/lib/roast-caption.ts');

export const REPORT_FRONTMATTER_ORDER = [
  'title',
  'subtitle',
  'category',
  'readingTime',
  'publishedAt',
  'keyTakeaways',
  'metrics',
];

export const LEARN_FRONTMATTER_ORDER = [
  'title',
  'track',
  'stepOrder',
  'summary',
  'duration',
  'publishedAt',
];

const TERM_IMPORT_LINE = 'import Term from "../../components/editorial/Term.astro";';

function serializeYamlValue(value) {
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function serializeFrontmatter(data, keyOrder = []) {
  const orderedKeys = [];
  const seen = new Set();
  for (const key of keyOrder) {
    if (key === 'slug') continue;
    if (data[key] !== undefined && data[key] !== null) {
      orderedKeys.push(key);
      seen.add(key);
    }
  }
  for (const key of Object.keys(data).sort()) {
    if (key === 'slug' || seen.has(key)) continue;
    if (data[key] !== undefined && data[key] !== null) {
      orderedKeys.push(key);
    }
  }
  return orderedKeys.map((k) => `${k}: ${serializeYamlValue(data[k])}`).join('\n');
}

export function serializeMdxDocument(data, body, keyOrder = []) {
  const fm = serializeFrontmatter(data, keyOrder);
  const cleanBody = String(body ?? '').replace(/^\r?\n+/, '').trimEnd();
  return `---\n${fm}\n---\n\n${cleanBody}\n`;
}

function mapOutsideCodeFences(md, transformLine) {
  const lines = String(md ?? '').split(/\r?\n/);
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
      out.push(line);
      continue;
    }
    if (inFence) {
      const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(line)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      out.push(line);
      continue;
    }
    out.push(transformLine(line));
  }
  return out.join('\n');
}

function replaceMarkersOnLine(line, replacer) {
  // Preserve inline code spans (single or multi-backtick) untouched.
  const parts = line.split(/((`+)[^\n]*?\2)/g);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    // Capture groups from split: every 3rd index starting at 0 is non-code prose.
    if (i % 3 === 0) {
      out.push(parts[i].replace(/\[\[([a-z0-9-]+)\|([^\]]+)\]\]/gi, replacer));
    } else if (i % 3 === 1) {
      out.push(parts[i]);
    }
  }
  return out.join('');
}

export function convertManuscriptMarkersToMdx(md) {
  return mapOutsideCodeFences(md, (line) =>
    replaceMarkersOnLine(line, (_, id, surface) => `<Term id="${id.toLowerCase()}">${surface}</Term>`)
  );
}

export function convertManuscriptMarkersToBriefMd(md) {
  return mapOutsideCodeFences(md, (line) =>
    replaceMarkersOnLine(line, (_, id, surface) => `[${surface}](/glossary/#${id.toLowerCase()})`)
  );
}

export function ensureTermImport(body) {
  const raw = String(body ?? '');
  const prose = stripFencedCodeBlocks(raw);
  if (!/<Term\b/.test(prose)) return raw;
  if (/^\s*import\s+Term\s+from\s+["'][^"']+["'];?/m.test(prose)) return raw;
  return `${TERM_IMPORT_LINE}\n\n${raw.replace(/^\r?\n+/, '')}`;
}

function readJsStringLiteral(src, startIdx) {
  const quote = src[startIdx];
  let i = startIdx + 1;
  let value = '';
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      i++;
      if (i >= src.length) throw new Error('Unterminated escape in roast-caption.ts string literal');
      const esc = src[i];
      if (esc === 'n') value += '\n';
      else if (esc === 'r') value += '\r';
      else if (esc === 't') value += '\t';
      else if (esc === '\\') value += '\\';
      else if (esc === "'") value += "'";
      else if (esc === '"') value += '"';
      else value += esc;
      i++;
      continue;
    }
    if (ch === quote) {
      return { value, endIdx: i + 1 };
    }
    value += ch;
    i++;
  }
  throw new Error('Unterminated string literal in roast-caption.ts');
}

export function parseRoastCaptionFallbacks(fileRaw) {
  const anchor = 'export const ROAST_CAPTION_FALLBACKS: Record<string, string> = {';
  const start = fileRaw.indexOf(anchor);
  if (start === -1) {
    throw new Error('Could not locate ROAST_CAPTION_FALLBACKS export in roast-caption.ts');
  }
  const bodyStart = start + anchor.length;
  const closeMatch = fileRaw.slice(bodyStart).match(/\r?\n\};/);
  if (!closeMatch || closeMatch.index === undefined) {
    throw new Error('Could not locate closing "};" for ROAST_CAPTION_FALLBACKS');
  }
  const bodyEnd = bodyStart + closeMatch.index;
  const before = fileRaw.slice(0, bodyStart);
  const body = fileRaw.slice(bodyStart, bodyEnd);
  const after = fileRaw.slice(bodyEnd);

  const entries = new Map();
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (/\s|,/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '/' && body[i + 1] === '/') {
      const nl = body.indexOf('\n', i);
      i = nl === -1 ? body.length : nl + 1;
      continue;
    }
    if (ch === '/' && body[i + 1] === '*') {
      const end = body.indexOf('*/', i + 2);
      if (end === -1) throw new Error('Unterminated block comment in ROAST_CAPTION_FALLBACKS');
      i = end + 2;
      continue;
    }
    if (ch !== "'" && ch !== '"') {
      throw new Error(`Unexpected token '${ch}' while parsing ROAST_CAPTION_FALLBACKS`);
    }
    const keyLit = readJsStringLiteral(body, i);
    i = keyLit.endIdx;
    while (i < body.length && /\s/.test(body[i])) i++;
    if (body[i] !== ':') {
      throw new Error(`Expected ':' after key '${keyLit.value}' in ROAST_CAPTION_FALLBACKS`);
    }
    i++;
    while (i < body.length && /\s/.test(body[i])) i++;
    if (body[i] !== "'" && body[i] !== '"') {
      throw new Error(`Expected string literal value for '${keyLit.value}' in ROAST_CAPTION_FALLBACKS`);
    }
    const valLit = readJsStringLiteral(body, i);
    i = valLit.endIdx;
    entries.set(keyLit.value, valLit.value);
  }

  return { entries, before, after };
}

function formatTsStringLiteral(str) {
  const s = String(str);
  const hasSingle = s.includes("'");
  const hasDouble = s.includes('"');
  if (hasSingle && !hasDouble && !s.includes('\n')) {
    return `"${s.replace(/\\/g, '\\\\')}"`;
  }
  return `'${s
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')}'`;
}

export function renderRoastCaptionFallbacks({ entries, before, after }) {
  const lines = [];
  for (const [slug, caption] of entries.entries()) {
    lines.push(`  ${formatTsStringLiteral(slug)}:\n    ${formatTsStringLiteral(caption)},`);
  }
  const inner = lines.length ? `\n${lines.join('\n')}` : '';
  return `${before}${inner}${after}`;
}

export function syncRoastCaptionFallback(
  slug,
  caption,
  { captionPath = DEFAULT_ROAST_CAPTION_PATH, dryRun = false } = {}
) {
  if (!captionPath || !fs.existsSync(captionPath)) {
    return { updated: false, path: captionPath, reason: 'caption file missing' };
  }
  const raw = fs.readFileSync(captionPath, 'utf8');
  const parsed = parseRoastCaptionFallbacks(raw);
  const prev = parsed.entries.get(slug);
  parsed.entries.set(slug, String(caption).trim());
  const nextRaw = renderRoastCaptionFallbacks(parsed);
  const changed = prev !== String(caption).trim() || nextRaw !== raw;
  if (!dryRun && changed) {
    fs.writeFileSync(captionPath, nextRaw, 'utf8');
  }
  return { updated: changed, path: captionPath };
}

export function removeRoastCaptionFallback(
  slug,
  { captionPath = DEFAULT_ROAST_CAPTION_PATH, dryRun = false } = {}
) {
  if (!captionPath || !fs.existsSync(captionPath)) {
    return { removed: false, path: captionPath, reason: 'caption file missing' };
  }
  const raw = fs.readFileSync(captionPath, 'utf8');
  const parsed = parseRoastCaptionFallbacks(raw);
  const existed = parsed.entries.delete(slug);
  if (!existed) return { removed: false, path: captionPath };
  if (!dryRun) {
    fs.writeFileSync(captionPath, renderRoastCaptionFallbacks(parsed), 'utf8');
  }
  return { removed: true, path: captionPath };
}
