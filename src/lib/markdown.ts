function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeLink(url: string): boolean {
  if (url.startsWith('/')) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatInline(raw: string): string {
  // First tokenize safe markdown links [text](url) before escaping remaining text
  const segments: string[] = [];
  let last = 0;
  const linkRe = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(raw)) !== null) {
    if (m.index > last) {
      segments.push(formatInlineText(escapeHtml(raw.slice(last, m.index))));
    }
    const label = formatInlineText(escapeHtml(m[1]));
    const href = m[2];
    if (isSafeLink(href)) {
      const safeHref = escapeHtml(href);
      const rel = href.startsWith('/') ? '' : ' target="_blank" rel="noopener noreferrer"';
      segments.push(`<a href="${safeHref}"${rel}>${label}</a>`);
    } else {
      segments.push(label);
    }
    last = m.index + m[0].length;
  }
  if (last < raw.length) {
    segments.push(formatInlineText(escapeHtml(raw.slice(last))));
  }
  return segments.join('');
}

function formatInlineText(escaped: string): string {
  const codeSpans: string[] = [];
  const withPlaceholders = escaped.replace(/`([^`]+)`/g, (_, code: string) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  const formatted = withPlaceholders
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return formatted.replace(/\u0000CODE(\d+)\u0000/g, (_, idx: string) => codeSpans[Number(idx)] ?? '');
}

export function renderSafeMarkdownHtml(md: string): string {
  const lines = md.split('\n');
  const out: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let tableRows: string[][] = [];

  const flushList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const [head, ...rest] = tableRows;
    const bodyRows = rest.filter((r) => !r.every((c) => /^:?-+:?$/.test(c)));
    out.push('<div class="overflow-x-auto"><table><thead><tr>');
    for (const cell of head) out.push(`<th scope="col">${formatInline(cell)}</th>`);
    out.push('</tr></thead><tbody>');
    for (const r of bodyRows) {
      out.push('<tr>');
      for (const cell of r) out.push(`<td>${formatInline(cell)}</td>`);
      out.push('</tr>');
    }
    out.push('</tbody></table></div>');
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      flushTable();
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      flushList();
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      tableRows.push(cells);
      continue;
    }
    flushTable();

    if (line.startsWith('## ')) {
      flushList();
      out.push(`<h2>${formatInline(line.slice(3))}</h2>`);
    } else if (line.startsWith('### ')) {
      flushList();
      out.push(`<h3>${formatInline(line.slice(4))}</h3>`);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (listType !== 'ul') {
        flushList();
        out.push('<ul>');
        listType = 'ul';
      }
      out.push(`<li>${formatInline(line.slice(2))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (listType !== 'ol') {
        flushList();
        out.push('<ol>');
        listType = 'ol';
      }
      out.push(`<li>${formatInline(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      flushList();
      out.push(`<p>${formatInline(line)}</p>`);
    }
  }

  flushList();
  flushTable();
  return out.join('\n');
}
