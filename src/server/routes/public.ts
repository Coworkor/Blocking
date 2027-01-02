import { Hono } from 'hono';
import { LEARN_CATALOG, REPORT_CATALOG } from '../../data/catalog';
import { GLOSSARY_TERMS, getGlossaryTerm, searchGlossaryTerms } from '../../data/glossary';
import { SIGNAL_GATE_KEYSTONE, SIGNAL_GATE_MONOLITH_PATH } from '../../lib/brand';
import { isPositiveVerdict } from '../../lib/verdict';
import { getActiveProviders } from '../ai/orchestrator';
import { searchBlockingCorpusWithMeta, type SearchCollectionType } from '../content/search';
import {
  getBriefBySlug,
  getRoastBySlug,
  listPublicBriefs,
  listRoastSignals,
  toPublicBriefDto,
} from '../db/content';
import { publicReadCors, safeWaitUntil, type AppEnv } from '../middleware';

const VALID_SEARCH_TYPES = new Set<string>(['report', 'learn', 'glossary', 'roast', 'brief']);
const SAFE_MEDIA_KEY = /^cartoons\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/;

function stripControlChars(str: string): string {
  return str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function escapeXml(str: string): string {
  return stripControlChars(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function charDisplayUnits(cp: number): number {
  if (
    cp >= 0x1100 &&
    (cp <= 0x115f ||
      cp === 0x2329 ||
      cp === 0x232a ||
      (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe10 && cp <= 0xfe6f) ||
      (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      cp >= 0x1f000)
  ) {
    return 2;
  }
  if (cp === 0x4d || cp === 0x57 || cp === 0x40 || cp === 0x25) {
    return 1.18;
  }
  return 1;
}

function measureDisplayUnits(str: string): number {
  let units = 0;
  for (const ch of str) {
    const cp = ch.codePointAt(0) ?? 0;
    units += charDisplayUnits(cp);
  }
  return units;
}

function truncateDisplayUnits(str: string, maxUnits: number): string {
  if (measureDisplayUnits(str) <= maxUnits) return str;
  let units = 0;
  let out = '';
  for (const ch of str) {
    const w = charDisplayUnits(ch.codePointAt(0) ?? 0);
    if (units + w + 1 > maxUnits) break;
    out += ch;
    units += w;
  }
  return `${out.trimEnd()}…`;
}

function splitLongToken(token: string, maxUnits: number): string[] {
  if (measureDisplayUnits(token) <= maxUnits) return [token];
  // Prefer breaking after '-' or '/' first when present
  const subParts = token.split(/(?<=[-/])/);
  const chunks: string[] = [];
  let cur = '';
  let curUnits = 0;

  const pushSlice = (piece: string) => {
    for (const ch of piece) {
      const w = charDisplayUnits(ch.codePointAt(0) ?? 0);
      if (curUnits + w > maxUnits && cur) {
        chunks.push(cur);
        cur = ch;
        curUnits = w;
      } else {
        cur += ch;
        curUnits += w;
      }
    }
  };

  for (const part of subParts) {
    const pw = measureDisplayUnits(part);
    if (pw > maxUnits) {
      pushSlice(part);
    } else if (curUnits + pw > maxUnits && cur) {
      chunks.push(cur);
      cur = part;
      curUnits = pw;
    } else {
      cur += part;
      curUnits += pw;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

function wrapText(text: string, maxUnits: number, maxLines = 3): string[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  for (const word of rawWords) {
    tokens.push(...splitLongToken(word, maxUnits));
  }

  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    const candidate = current ? `${current} ${w}` : w;
    if (measureDisplayUnits(candidate) > maxUnits && current) {
      lines.push(current);
      if (lines.length === maxLines) {
        lines[maxLines - 1] = truncateDisplayUnits(`${lines[maxLines - 1]} ${w}`, maxUnits);
        return lines;
      }
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) {
    if (lines.length === maxLines) {
      lines[maxLines - 1] = truncateDisplayUnits(`${lines[maxLines - 1]} ${current}`, maxUnits);
    } else {
      lines.push(current);
    }
  }
  return lines;
}

export const publicRoutes = new Hono<AppEnv>();

for (const pattern of [
  '/health',
  '/search',
  '/glossary',
  '/glossary/*',
  '/reports',
  '/signals',
  '/signals/*',
  '/briefs',
  '/briefs/*',
  '/media/*',
  '/og',
]) {
  publicRoutes.use(pattern, publicReadCors);
}

publicRoutes.get('/health', (c) => {
  return c.json({
    ok: true,
    service: 'blocking-net',
    timestamp: new Date().toISOString(),
    providers: getActiveProviders(c.env ?? {}),
  });
});

publicRoutes.get('/search', async (c) => {
  const q = (c.req.query('q') || '').trim().slice(0, 160);
  const rawType = (c.req.query('type') || 'all').toLowerCase();
  const rawLim = Number(c.req.query('limit') ?? 12);
  const limit = Number.isFinite(rawLim) ? Math.min(30, Math.max(1, Math.floor(rawLim))) : 12;

  const types: SearchCollectionType[] | undefined =
    rawType !== 'all' && VALID_SEARCH_TYPES.has(rawType)
      ? [rawType as SearchCollectionType]
      : undefined;

  const cacheKeyUrl = new URL('/api/search', c.req.url);
  cacheKeyUrl.searchParams.set('q', q.toLowerCase());
  cacheKeyUrl.searchParams.set('type', rawType);
  cacheKeyUrl.searchParams.set('limit', String(limit));
  const cacheStorage = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  if (cacheStorage) {
    const cached = await cacheStorage.match(cacheReq).catch(() => null);
    if (cached) return cached;
  }

  const { results, degraded } = await searchBlockingCorpusWithMeta(c.env, q, {
    types,
    limit,
    origin: new URL(c.req.url).origin,
  });
  const payload = JSON.stringify({
    ok: true,
    query: q,
    type: rawType,
    count: results.length,
    results,
  });
  const response = new Response(payload, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': degraded ? 'no-store' : 'public, max-age=60, s-maxage=120',
      'access-control-allow-origin': '*',
    },
  });

  if (cacheStorage && !degraded) {
    safeWaitUntil(c, cacheStorage.put(cacheReq, response.clone()).catch(() => undefined));
  }
  return response;
});

publicRoutes.get('/glossary', (c) => {
  const q = c.req.query('q') || '';
  const items = q ? searchGlossaryTerms(q) : GLOSSARY_TERMS;
  return c.json({ ok: true, count: items.length, terms: items });
});

publicRoutes.get('/glossary/:id', (c) => {
  const term = getGlossaryTerm(c.req.param('id'));
  if (!term) return c.json({ ok: false, code: 'NOT_FOUND', error: 'Term not found' }, 404);
  return c.json({ ok: true, term });
});

publicRoutes.get('/reports', (c) => {
  return c.json({
    ok: true,
    count: REPORT_CATALOG.length,
    reports: REPORT_CATALOG.map((r) => ({
      ...r,
      markdownUrl: `https://blocking.net/reports/${r.slug}.md`,
    })),
    learn: LEARN_CATALOG.map((l) => ({
      ...l,
      markdownUrl: `https://blocking.net/learn/${l.slug}.md`,
    })),
  });
});

publicRoutes.get('/signals', async (c) => {
  if (!c.env?.DB) return c.json({ ok: true, signals: [] });
  const rawLim = Number(c.req.query('limit') ?? 20);
  const limit = Number.isFinite(rawLim) ? Math.min(50, Math.max(1, Math.floor(rawLim))) : 20;
  const roasts = await listRoastSignals(c.env.DB, limit);
  const sanitized = roasts.map(({ cartoonPrompt: _cp, ...rest }) => rest);
  return c.json({ ok: true, count: sanitized.length, signals: sanitized });
});

publicRoutes.get('/signals/:slug', async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, code: 'NOT_FOUND', error: 'Not found' }, 404);
  const roast = await getRoastBySlug(c.env.DB, c.req.param('slug'), false);
  if (!roast) return c.json({ ok: false, code: 'NOT_FOUND', error: 'Roast not found' }, 404);
  const { cartoonPrompt: _cp, ...rest } = roast;
  return c.json({ ok: true, signal: rest });
});

publicRoutes.get('/briefs', async (c) => {
  if (!c.env?.DB) return c.json({ ok: true, briefs: [] });
  const rawLim = Number(c.req.query('limit') ?? 24);
  const limit = Number.isFinite(rawLim) ? Math.min(50, Math.max(1, Math.floor(rawLim))) : 24;
  const briefs = (await listPublicBriefs(c.env.DB, limit, false, false)).map(toPublicBriefDto);
  return c.json({ ok: true, count: briefs.length, briefs });
});

publicRoutes.get('/briefs/:slug', async (c) => {
  if (!c.env?.DB) return c.json({ ok: false, code: 'NOT_FOUND', error: 'Not found' }, 404);
  const brief = await getBriefBySlug(c.env.DB, c.req.param('slug'), false);
  if (!brief) return c.json({ ok: false, code: 'NOT_FOUND', error: 'Brief not found' }, 404);

  if (!brief.isListed) {
    c.header('X-Robots-Tag', 'noindex, nofollow');
    c.header('Cache-Control', 'private, no-store');
  } else {
    c.header('Cache-Control', 'public, max-age=120, s-maxage=300');
  }
  return c.json({ ok: true, brief: toPublicBriefDto(brief) });
});

publicRoutes.get('/media/*', async (c) => {
  const key = c.req.path.replace(/^\/api\/media\//, '');
  if (!SAFE_MEDIA_KEY.test(key)) {
    return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Invalid media key' }, 400);
  }

  const ext = key.split('.').pop()?.toLowerCase();
  const safeMime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

  if (c.env?.MEDIA) {
    const object = await c.env.MEDIA.get(key);
    if (object) {
      return new Response(object.body, {
        headers: {
          'content-type': safeMime,
          'x-content-type-options': 'nosniff',
          'cache-control': 'public, max-age=31536000, immutable',
        },
      });
    }
  }

  if (c.env?.ASSETS) {
    const assetRes = await c.env.ASSETS.fetch(new URL(`/images/${key}`, c.req.url)).catch(() => null);
    if (assetRes?.ok) {
      return new Response(assetRes.body, {
        headers: {
          'content-type': safeMime,
          'x-content-type-options': 'nosniff',
          'cache-control': 'public, max-age=31536000, immutable',
        },
      });
    }
  }

  const titleLabel = escapeXml(
    stripControlChars(key.replace(/^cartoons\//, '').replace(/\.\w+$/, '').replace(/-/g, ' ')).slice(0, 46)
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
    <defs>
      <pattern id="swiss-grid" width="32" height="32" patternUnits="userSpaceOnUse">
        <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#18181b" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="960" height="540" fill="#09090b"/>
    <rect width="960" height="540" fill="url(#swiss-grid)"/>
    <rect x="32" y="32" width="896" height="476" fill="none" stroke="#27272a" stroke-width="2"/>
    <g transform="translate(448, 176)">
      <path fill-rule="evenodd" clip-rule="evenodd" d="${SIGNAL_GATE_MONOLITH_PATH}" fill="#fafafa"/>
      <rect x="${SIGNAL_GATE_KEYSTONE.x}" y="${SIGNAL_GATE_KEYSTONE.y}" width="${SIGNAL_GATE_KEYSTONE.width}" height="${SIGNAL_GATE_KEYSTONE.height}" fill="#ff4d00"/>
    </g>
    <rect x="310" y="264" width="340" height="34" fill="#ff4d00" fill-opacity="0.16" stroke="#ff4d00" stroke-opacity="0.55" stroke-width="1.5"/>
    <text x="480" y="286" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" fill="#ffd5c2" letter-spacing="2">BLOCKING SATIRE DISPATCH</text>
    <text x="480" y="344" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="24" font-weight="800" fill="#fafafa">${titleLabel || 'EDITORIAL SIGNAL ARCHIVE'}</text>
  </svg>`;
  return new Response(svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'x-content-type-options': 'nosniff',
      'cache-control': 'public, max-age=60',
    },
  });
});

publicRoutes.get('/og', (c) => {
  const title = stripControlChars(
    c.req.query('title') || 'Blocking the noise. Decoding AI x on-chain reality.'
  ).slice(0, 120);
  const rawKicker = stripControlChars(
    c.req.query('kicker') || 'BLOCKING.NET · INTELLIGENCE & SATIRE'
  );
  const rawStamp = stripControlChars(c.req.query('stamp') || 'VERIFIED SIGNAL');

  const upperKickerDisplay = truncateDisplayUnits(rawKicker.toUpperCase(), 44);
  const upperStampFull = rawStamp.toUpperCase();
  const upperStampDisplay = truncateDisplayUnits(upperStampFull, 24);

  const isPositiveStamp =
    isPositiveVerdict(upperStampFull) ||
    upperStampFull.includes('VERIFIED') ||
    upperStampFull.includes('RESEARCH') ||
    /^\d+\s*MIN(\s+READ)?$/.test(upperStampFull.trim());

  const stampStroke = isPositiveStamp ? '#38bdf8' : '#ff4d00';
  const stampTextFill = isPositiveStamp ? '#bae6fd' : '#ffd5c2';

  const lines = wrapText(title, 30, 3);
  const fontSize = lines.length >= 3 ? 48 : 54;
  const lineGap = lines.length >= 3 ? 60 : 68;
  const titleSvg = lines
    .map(
      (line, idx) =>
        `<text x="80" y="${278 + idx * lineGap}" font-family="-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="-1.6" fill="#fafafa">${escapeXml(line)}</text>`
    )
    .join('\n');

  const kickerUpperEscaped = escapeXml(upperKickerDisplay);
  const kickerWidth = Math.min(680, Math.max(240, Math.ceil(measureDisplayUnits(upperKickerDisplay) * 10.6 + 56)));
  const stampWidth = Math.min(380, Math.max(190, Math.ceil(measureDisplayUnits(upperStampDisplay) * 11.2 + 50)));
  const stampX = 1120 - stampWidth;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
    <defs>
      <pattern id="swiss-grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#18181b" stroke-width="1"/>
      </pattern>
      <radialGradient id="hero-glow" cx="50%" cy="0%" r="75%">
        <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.22"/>
        <stop offset="55%" stop-color="#ff4d00" stop-opacity="0.06"/>
        <stop offset="100%" stop-color="#09090b" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1200" height="630" fill="#09090b"/>
    <rect width="1200" height="630" fill="url(#swiss-grid)"/>
    <rect width="1200" height="630" fill="url(#hero-glow)"/>

    <rect x="44" y="44" width="1112" height="542" fill="none" stroke="#27272a" stroke-width="2"/>
    <line x1="44" y1="142" x2="1156" y2="142" stroke="#27272a" stroke-width="2"/>
    <line x1="44" y1="504" x2="1156" y2="504" stroke="#27272a" stroke-width="2"/>

    <g stroke="#71717a" stroke-width="2">
      <line x1="36" y1="142" x2="52" y2="142"/><line x1="44" y1="134" x2="44" y2="150"/>
      <line x1="1148" y1="142" x2="1164" y2="142"/><line x1="1156" y1="134" x2="1156" y2="150"/>
      <line x1="36" y1="504" x2="52" y2="504"/><line x1="44" y1="496" x2="44" y2="512"/>
      <line x1="1148" y1="504" x2="1164" y2="504"/><line x1="1156" y1="496" x2="1156" y2="512"/>
    </g>

    <g transform="translate(76, 67) scale(0.82)">
      <path fill-rule="evenodd" clip-rule="evenodd" d="${SIGNAL_GATE_MONOLITH_PATH}" fill="#fafafa"/>
      <rect x="${SIGNAL_GATE_KEYSTONE.x}" y="${SIGNAL_GATE_KEYSTONE.y}" width="${SIGNAL_GATE_KEYSTONE.width}" height="${SIGNAL_GATE_KEYSTONE.height}" fill="#ff4d00"/>
    </g>
    <text x="138" y="106" font-family="-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="35" font-weight="900" letter-spacing="-1.4" fill="#fafafa">BLOCKING<tspan fill="#ff4d00" dx="4" font-size="22">&#x25AA;</tspan></text>
    <text x="1116" y="100" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="600" letter-spacing="1.6" fill="#a1a1aa">BLOCKING.NET // AI &#xD7; ON-CHAIN</text>

    <rect x="80" y="182" width="${kickerWidth}" height="34" fill="#7c3aed" fill-opacity="0.2" stroke="#a78bfa" stroke-opacity="0.45" stroke-width="1.5"/>
    <rect x="94" y="195" width="8" height="8" fill="#ff4d00"/>
    <text x="114" y="204" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="700" letter-spacing="1.6" fill="#ede9fe">${kickerUpperEscaped}</text>

    ${titleSvg}

    <text x="80" y="551" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="600" letter-spacing="1.2" fill="#a1a1aa">AI &#xD7; BLOCKCHAIN RESEARCH · DAILY ROASTS · MAX BLOCK MCP</text>

    <rect x="${stampX}" y="524" width="${stampWidth}" height="42" fill="${stampStroke}" fill-opacity="0.15" stroke="${stampStroke}" stroke-opacity="0.6" stroke-width="1.5"/>
    <text x="${stampX + stampWidth / 2}" y="550" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="700" letter-spacing="1.8" fill="${stampTextFill}">${escapeXml(upperStampDisplay)}</text>
  </svg>`;

  return new Response(svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'x-content-type-options': 'nosniff',
      'cache-control': 'public, max-age=3600',
    },
  });
});
