import { Hono } from 'hono';
import { LEARN_CATALOG, REPORT_CATALOG } from '../../data/catalog';
import { GLOSSARY_TERMS, getGlossaryTerm, searchGlossaryTerms } from '../../data/glossary';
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

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > maxChars && current) {
      lines.push(current.trim());
      current = w;
    } else {
      current = (current + ' ' + w).trim();
    }
  }
  if (current) lines.push(current.trim());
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600" width="960" height="600">
    <defs>
      <pattern id="hatch" width="8" height="8" patternTransform="rotate(35)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="8" stroke="#111215" stroke-width="0.9" stroke-opacity="0.14"/>
      </pattern>
    </defs>
    <rect width="960" height="600" fill="#FAF8F5"/>
    <rect x="24" y="24" width="912" height="552" fill="url(#hatch)" stroke="#111215" stroke-width="2"/>
    <rect x="44" y="44" width="872" height="512" fill="#FAF8F5" stroke="#111215" stroke-width="1"/>
    <rect x="330" y="260" width="300" height="36" fill="#E03E2D"/>
    <text x="480" y="284" text-anchor="middle" font-family="monospace" font-size="14" font-weight="bold" fill="#FFFFFF" letter-spacing="2">BLOCKING EDITORIAL PRESS</text>
    <text x="480" y="345" text-anchor="middle" font-family="Georgia, serif" font-size="24" fill="#111215">${titleLabel || 'SATIRICAL EDITION'}</text>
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
    c.req.query('title') || 'Blocking the Noise. Decoding AI x On-Chain Reality.'
  ).slice(0, 100);
  const kicker = stripControlChars(
    c.req.query('kicker') || 'BLOCKING.NET · INTELLIGENCE & SATIRE'
  ).slice(0, 44);
  const stamp = stripControlChars(c.req.query('stamp') || 'VERIFIED SIGNAL').slice(0, 24);

  const lines = wrapText(title, 30).slice(0, 3);
  const titleSvg = lines
    .map(
      (line, idx) =>
        `<text x="72" y="${260 + idx * 66}" font-family="Georgia, serif" font-size="52" font-weight="700" fill="#111215">${escapeXml(line)}</text>`
    )
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
    <rect width="1200" height="630" fill="#FAF8F5"/>
    <rect x="36" y="36" width="1128" height="558" fill="none" stroke="#111215" stroke-width="2"/>
    <line x1="36" y1="126" x2="1164" y2="126" stroke="#E4E0D5" stroke-width="2"/>
    <text x="72" y="94" font-family="Georgia, serif" font-size="34" font-weight="700" fill="#111215" letter-spacing="4">BLOCKING</text>
    <text x="1128" y="92" text-anchor="end" font-family="monospace" font-size="18" fill="#57534E">blocking.net · Global Edition</text>
    <text x="72" y="182" font-family="monospace" font-size="18" font-weight="700" fill="#3D4CE0" letter-spacing="2">${escapeXml(kicker.toUpperCase())}</text>
    ${titleSvg}
    <g transform="translate(810, 455) rotate(-3)">
      <rect x="0" y="0" width="310" height="62" rx="4" fill="none" stroke="#E03E2D" stroke-width="4"/>
      <text x="155" y="40" text-anchor="middle" font-family="monospace" font-size="22" font-weight="700" fill="#E03E2D" letter-spacing="2">${escapeXml(stamp.toUpperCase())}</text>
    </g>
    <text x="72" y="544" font-family="monospace" font-size="18" fill="#57534E">AI x Blockchain Research, Daily Roasts &amp; Max Block Agent</text>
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
