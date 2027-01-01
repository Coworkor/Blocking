const SITE_ORIGIN = 'https://blocking.net';

export interface StaticArticleSearchEntry {
  type: 'report' | 'learn';
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  track?: string;
  stepOrder?: number;
  readingTime: string;
  publishedAt: string;
  headings: string[];
  termIds: string[];
  keyTakeaways: string[];
  bodyExcerpt: string;
  path: string;
  url: string;
}

export interface MdxFrontmatterRecord {
  [key: string]: unknown;
  title?: string;
  subtitle?: string;
  summary?: string;
  category?: string;
  track?: string;
  stepOrder?: number;
  readingTime?: string;
  duration?: string;
  publishedAt?: string;
  keyTakeaways?: string[];
  metrics?: Array<{ label?: string; value?: string; delta?: string }>;
}

function stripFencedCodeBlocks(raw: string): string {
  const lines = String(raw || '').split(/\r?\n/);
  const out: string[] = [];
  let inFence = false;
  let fenceChar = '';
  for (const line of lines) {
    const m = line.trim().match(/^(`{3,}|~{3,})/);
    if (m) {
      const ch = m[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      continue;
    }
    if (!inFence) out.push(line);
  }
  return out.join('\n');
}

function stripInlineCode(raw: string): string {
  return raw.replace(/`[^`]+`/g, ' ');
}

/**
 * Strips top-level MDX imports and replaces `<Term id="...">label</Term>` tags
 * outside fenced code blocks while keeping fenced code blocks verbatim.
 */
export function cleanMdxBodyToMarkdown(rawBody: string): string {
  const lines = String(rawBody || '').split(/\r?\n/);
  const out: string[] = [];
  let inFence = false;
  let fenceMarker = '';

  for (const line of lines) {
    const trimmed = line.trim();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker) {
        inFence = false;
        fenceMarker = '';
      }
      out.push(line);
      continue;
    }

    if (inFence) {
      out.push(line);
      continue;
    }

    if (/^\s*import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/.test(line)) {
      continue;
    }

    const cleanedLine = line.replace(
      /<Term\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/Term>/g,
      (_, id: string, label: string) => `[${label.trim()}](${SITE_ORIGIN}/glossary/#${id.trim()})`
    );
    out.push(cleanedLine);
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function extractHeadings(markdownBody: string): string[] {
  const prose = stripFencedCodeBlocks(markdownBody);
  const headings: string[] = [];
  for (const line of prose.split(/\r?\n/)) {
    const m = line.match(/^(#{2,3})\s+(.+?)\s*$/);
    if (!m) continue;
    const text = m[2]
      .replace(/<Term\b[^>]*>([\s\S]*?)<\/Term>/gi, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();
    if (text) headings.push(text);
  }
  return headings;
}

function extractTermIds(markdownBody: string): string[] {
  const prose = stripFencedCodeBlocks(markdownBody);
  const ids = new Set<string>();
  for (const m of prose.matchAll(/<Term\s+id=["']([^"']+)["']/g)) {
    ids.add(m[1]);
  }
  return [...ids].sort();
}

function makeExcerpt(markdownBody: string, maxLen = 650): string {
  const prose = stripInlineCode(stripFencedCodeBlocks(markdownBody))
    .replace(/^import\s+.*$/gm, '')
    .replace(/<Term\b[^>]*>([\s\S]*?)<\/Term>/gi, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return prose.length <= maxLen ? prose : `${prose.slice(0, maxLen).trimEnd()}…`;
}

export function formatReportFullMarkdown(
  slug: string,
  data: MdxFrontmatterRecord,
  rawBody: string
): string {
  const title = String(data.title || slug);
  const subtitle = data.subtitle ? String(data.subtitle) : '';
  const category = String(data.category || 'Research');
  const readingTime = data.readingTime ? String(data.readingTime) : '';
  const publishedAt = data.publishedAt ? String(data.publishedAt) : '';
  const canonicalUrl = `${SITE_ORIGIN}/reports/${slug}/`;
  const takeaways = Array.isArray(data.keyTakeaways) ? data.keyTakeaways.map(String) : [];
  const metrics = Array.isArray(data.metrics) ? data.metrics : [];

  const headerLines = [
    `# ${title}`,
    '',
    ...(subtitle ? [`> ${subtitle}`, ''] : []),
    `- **Collection:** BLOCKING Deep Dive Report`,
    `- **Category:** ${category}`,
    ...(publishedAt ? [`- **Published:** ${publishedAt}`] : []),
    ...(readingTime ? [`- **Reading Time:** ${readingTime}`] : []),
    `- **Canonical URL:** ${canonicalUrl}`,
  ];

  if (takeaways.length > 0) {
    headerLines.push('', '## Key Takeaways', '');
    for (const item of takeaways) {
      headerLines.push(`- ${item}`);
    }
  }

  if (metrics.length > 0) {
    headerLines.push('', '## Benchmark Telemetry', '', '| Metric | Value | Context |', '| :--- | :--- | :--- |');
    for (const m of metrics) {
      const lbl = String(m.label || '').replace(/\|/g, '\\|');
      const val = String(m.value || '').replace(/\|/g, '\\|');
      const delta = String(m.delta || '').replace(/\|/g, '\\|');
      headerLines.push(`| ${lbl} | ${val} | ${delta} |`);
    }
  }

  const cleanBody = cleanMdxBodyToMarkdown(rawBody);
  return `${headerLines.join('\n')}\n\n---\n\n${cleanBody}\n`;
}

export function formatLearnFullMarkdown(
  slug: string,
  data: MdxFrontmatterRecord,
  rawBody: string
): string {
  const title = String(data.title || slug);
  const summary = data.summary ? String(data.summary) : '';
  const track = String(data.track || 'builder');
  const stepOrder = Number(data.stepOrder ?? 1);
  const duration = data.duration ? String(data.duration) : '';
  const publishedAt = data.publishedAt ? String(data.publishedAt) : '';
  const canonicalUrl = `${SITE_ORIGIN}/learn/${slug}/`;

  const headerLines = [
    `# ${title}`,
    '',
    ...(summary ? [`> ${summary}`, ''] : []),
    `- **Collection:** BLOCKING Learn Hub`,
    `- **Curriculum Track:** ${track.toUpperCase()} · Step ${stepOrder}`,
    ...(duration ? [`- **Duration:** ${duration}`] : []),
    ...(publishedAt ? [`- **Published:** ${publishedAt}`] : []),
    `- **Canonical URL:** ${canonicalUrl}`,
  ];

  const cleanBody = cleanMdxBodyToMarkdown(rawBody);
  return `${headerLines.join('\n')}\n\n---\n\n${cleanBody}\n`;
}

export function buildStaticSearchEntryFromMdx(
  type: 'report' | 'learn',
  slug: string,
  data: MdxFrontmatterRecord,
  rawBody: string
): StaticArticleSearchEntry {
  const itemPath = type === 'report' ? `/reports/${slug}/` : `/learn/${slug}/`;
  if (type === 'report') {
    return {
      type: 'report',
      slug,
      title: String(data.title || slug),
      subtitle: data.subtitle ? String(data.subtitle) : '',
      category: String(data.category || 'Research'),
      readingTime: data.readingTime ? String(data.readingTime) : '',
      publishedAt: data.publishedAt ? String(data.publishedAt) : '',
      headings: extractHeadings(rawBody),
      termIds: extractTermIds(rawBody),
      keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways.map(String) : [],
      bodyExcerpt: makeExcerpt(rawBody),
      path: itemPath,
      url: `${SITE_ORIGIN}${itemPath}`,
    };
  }
  const track = String(data.track || 'builder');
  const stepOrder = Number(data.stepOrder ?? 1);
  return {
    type: 'learn',
    slug,
    title: String(data.title || slug),
    subtitle: data.summary ? String(data.summary) : '',
    category: `${track} · Step ${stepOrder}`,
    track,
    stepOrder,
    readingTime: data.duration ? String(data.duration) : '',
    publishedAt: data.publishedAt ? String(data.publishedAt) : '',
    headings: extractHeadings(rawBody),
    termIds: extractTermIds(rawBody),
    keyTakeaways: [],
    bodyExcerpt: makeExcerpt(rawBody),
    path: itemPath,
    url: `${SITE_ORIGIN}${itemPath}`,
  };
}

function unquoteYamlScalar(raw: string): string {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      try {
        return JSON.parse(s);
      } catch {
        return s.slice(1, -1);
      }
    }
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

/**
 * Lightweight frontmatter parser used strictly by Node CLI fallbacks (`!env?.ASSETS`).
 * Supports simple scalars, JSON arrays, and YAML `- "..."` string/object lists.
 */
export function parseMdxFrontmatter(raw: string): { data: MdxFrontmatterRecord; body: string } {
  const match = String(raw || '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: String(raw || '') };

  const fmLines = match[1].split(/\r?\n/);
  const data: MdxFrontmatterRecord = {};
  let currentKey: string | null = null;
  let currentList: unknown[] | null = null;
  let currentObj: Record<string, string> | null = null;

  const flush = () => {
    if (currentKey && currentList) {
      if (currentObj) {
        currentList.push(currentObj);
        currentObj = null;
      }
      data[currentKey] = currentList;
    }
    currentKey = null;
    currentList = null;
  };

  for (const line of fmLines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;

    if (currentKey && currentList) {
      const listItem = line.match(/^\s*-\s+(.*)$/);
      if (listItem) {
        if (currentObj) {
          currentList.push(currentObj);
          currentObj = null;
        }
        const rest = listItem[1].trim();
        const kv = rest.match(/^([a-zA-Z_][a-zA-Z0-9_]*):\s*(.*)$/);
        if (kv) {
          currentObj = { [kv[1]]: unquoteYamlScalar(kv[2]) };
        } else {
          currentList.push(unquoteYamlScalar(rest));
        }
        continue;
      }
      const nestedKv = line.match(/^\s{4,}([a-zA-Z_][a-zA-Z0-9_]*):\s*(.*)$/);
      if (nestedKv && currentObj) {
        currentObj[nestedKv[1]] = unquoteYamlScalar(nestedKv[2]);
        continue;
      }
      flush();
    }

    const kv = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const value = kv[2].trim();
    if (!value) {
      currentKey = key;
      currentList = [];
      continue;
    }
    if (value.startsWith('[')) {
      try {
        data[key] = JSON.parse(value);
        continue;
      } catch {
        // fall through
      }
    }
    if (/^\d+$/.test(value)) {
      data[key] = Number(value);
      continue;
    }
    data[key] = unquoteYamlScalar(value);
  }
  flush();

  return { data, body: match[2] };
}
