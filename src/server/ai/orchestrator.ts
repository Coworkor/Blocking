import type { AppBindings } from '../types';
import { slugify } from '../security/crypto';

export type CompanionMode = 'roast' | 'alpha' | 'decode' | 'eli5' | 'ask';

const MAX_BLOCK_SYSTEM_PROMPT = `You are Max Block, Editor-in-Chief and Autonomous Research Agent at BLOCKING (blocking.net).
Voice:
- Sharp, New Yorker / Economist satirical wit when auditing hype ("Roast the Hype") or spotting governance theater.
- Crystal-clear, zero-jargon institutional rigor when explaining technical primitives ("3-Line Alpha", "Decode the Stack", "ELI5") or running due diligence.
- Never shill tokens, never fabricate numbers, and explicitly distinguish verified evidence from narrative spin.
- Keep responses tight, structured with concise markdown bullets or bold headers, under 280 words for companion reads.`;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'about', 'what', 'how', 'why', 'does', 'will', 'can', 'are',
  'protocol', 'token', 'project', 'crypto', 'blockchain', 'analysis', 'research', 'brief',
  'economics', 'subnet', 'emissions', 'staking', 'versus', 'vs', 'into', 'from', 'that',
]);

export function getActiveProviders(env: AppBindings) {
  return {
    workersAi: Boolean(env.AI),
    xaiGrok: Boolean(env.XAI_API_KEY),
    openai: Boolean(env.OPENAI_API_KEY),
    telegramBroadcast: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
    resendEmail: Boolean(env.RESEND_API_KEY),
    xOAuth: Boolean(env.X_CLIENT_ID && env.X_CLIENT_SECRET),
  };
}

export async function streamCompanionResponse(
  env: AppBindings,
  input: {
    pageTitle: string;
    pageUrl: string;
    pageExcerpt: string;
    selectedText?: string;
    prompt?: string;
    mode: CompanionMode;
  }
): Promise<{ stream: ReadableStream<Uint8Array>; provider: string }> {
  const modeDirective: Record<CompanionMode, string> = {
    roast:
      'Audit this page/selection with skeptical editorial bite: expose hype, centralization traps, circular tokenomics, or unverified benchmarks.',
    alpha:
      'Return 3 ultra-dense bullets: (1) Core thesis, (2) Hard mechanics/numbers, (3) Why it matters for builders & capital.',
    decode:
      'Translate the technical AI x blockchain stack here into plain English and highlight the key architectural trade-offs.',
    eli5:
      'Explain this clearly to a smart newcomer with zero jargon, using one concrete real-world analogy.',
    ask: 'Answer the user question directly using the provided page context and rigorous AI/crypto domain knowledge.',
  };

  const userMessage = [
    `Page: ${input.pageTitle} (${input.pageUrl})`,
    input.selectedText ? `Highlighted passage:\n"""\n${input.selectedText.slice(0, 1800)}\n"""` : '',
    input.pageExcerpt ? `Article context:\n"""\n${input.pageExcerpt.slice(0, 4500)}\n"""` : '',
    `Task (${input.mode}): ${modeDirective[input.mode]}`,
    input.prompt ? `User question: ${input.prompt.slice(0, 800)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const encoder = new TextEncoder();

  if (env.OPENAI_API_KEY) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          stream: true,
          temperature: 0.45,
          messages: [
            { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
            { role: 'user', content: userMessage },
          ],
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (resp.ok && resp.body) {
        return {
          stream: normalizeOpenAISSEStream(resp.body, 'openai:gpt-4o-mini'),
          provider: 'openai:gpt-4o-mini',
        };
      }
    } catch {
      // Fall through
    }
  }

  if (env.XAI_API_KEY) {
    try {
      const resp = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.XAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'grok-3-mini',
          stream: true,
          temperature: 0.5,
          messages: [
            { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
            { role: 'user', content: userMessage },
          ],
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (resp.ok && resp.body) {
        return {
          stream: normalizeOpenAISSEStream(resp.body, 'xai:grok-3-mini'),
          provider: 'xai:grok-3-mini',
        };
      }
    } catch {
      // Fall through
    }
  }

  if (env.AI) {
    try {
      const aiStream = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        messages: [
          { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
          { role: 'user', content: userMessage },
        ],
        max_tokens: 700,
        temperature: 0.45,
        stream: true,
      });

      if (aiStream instanceof ReadableStream) {
        return {
          stream: normalizeWorkersAISSEStream(aiStream, 'cloudflare:llama-3.3-70b'),
          provider: 'cloudflare:llama-3.3-70b',
        };
      }

      const text = extractWorkersAIText(aiStream);
      return {
        stream: singleShotSSE(encoder, text, 'cloudflare:llama-3.3-70b'),
        provider: 'cloudflare:llama-3.3-70b',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Workers AI unavailable';
      return {
        stream: singleShotSSE(
          encoder,
          `**Max Block Diagnostic Note:** Live inference hit a temporary edge error (${msg}). Try again in a moment.`,
          'fallback'
        ),
        provider: 'fallback',
      };
    }
  }

  return {
    stream: singleShotSSE(
      encoder,
      `**Max Block (Local Preview Mode):** Configure Cloudflare AI binding or OpenAI/xAI keys to stream live synthesis for *${input.pageTitle}*.`,
      'local-preview'
    ),
    provider: 'local-preview',
  };
}

function extractEntityKeyword(query: string): string {
  const words = query
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w.toLowerCase()));
  return words[0] || query.trim().split(/\s+/)[0] || '';
}

function matchesWholeWord(haystackLower: string, term: string): boolean {
  if (!term || term.length < 3) return false;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(haystackLower);
}

export async function fetchLiveTelemetry(query: string, hasLiveX: boolean): Promise<Record<string, unknown>> {
  const keyword = extractEntityKeyword(query);
  const telemetry: Record<string, unknown> = {
    fetchedAt: new Date().toISOString(),
    extractedKeyword: keyword,
    liveSocialSource: hasLiveX ? 'xAI Grok Live X Search' : 'Model Synthesis (Connect XAI_API_KEY for live X posts)',
    sources: [] as string[],
  };

  if (keyword.length >= 2) {
    try {
      const cgUrl = `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(keyword)}`;
      const cgRes = await fetch(cgUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'blocking.net-agent/1.0' },
        signal: AbortSignal.timeout(3500),
      });
      if (cgRes.ok) {
        const cgData = (await cgRes.json()) as {
          coins?: Array<{ id: string; name: string; symbol: string; market_cap_rank?: number }>;
        };
        const topCoin = cgData.coins?.[0];
        if (topCoin) {
          const assetInfo: Record<string, unknown> = {
            id: topCoin.id,
            name: topCoin.name,
            symbol: topCoin.symbol,
            marketCapRank: topCoin.market_cap_rank ?? null,
          };
          // Fetch real spot price, MCap, FDV, and circulating float
          try {
            const detailRes = await fetch(
              `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(topCoin.id)}?localization=false&tickers=false&community_data=false&developer_data=false`,
              {
                headers: { Accept: 'application/json', 'User-Agent': 'blocking.net-agent/1.0' },
                signal: AbortSignal.timeout(3500),
              }
            );
            if (detailRes.ok) {
              const detail = (await detailRes.json()) as {
                market_data?: {
                  current_price?: { usd?: number };
                  market_cap?: { usd?: number };
                  fully_diluted_valuation?: { usd?: number };
                  price_change_percentage_24h?: number;
                  circulating_supply?: number;
                  total_supply?: number;
                };
              };
              const md = detail.market_data;
              if (md) {
                assetInfo.priceUsd = md.current_price?.usd ?? null;
                assetInfo.marketCapUsd = md.market_cap?.usd ?? null;
                assetInfo.fdvUsd = md.fully_diluted_valuation?.usd ?? null;
                assetInfo.change24hPct = md.price_change_percentage_24h ?? null;
                if (md.circulating_supply && md.total_supply && md.total_supply > 0) {
                  assetInfo.circulatingPct = Number(((md.circulating_supply / md.total_supply) * 100).toFixed(1));
                }
              }
            }
          } catch {
            // Keep basic search metadata if detail endpoint throttles
          }
          telemetry.matchedAsset = assetInfo;
          (telemetry.sources as string[]).push('CoinGecko Market API');
        }
      }
    } catch {
      // Best-effort live enrichment
    }
  }

  try {
    const llamaRes = await fetch('https://api.llama.fi/v2/chains', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3500),
    });
    if (llamaRes.ok) {
      const chains = (await llamaRes.json()) as Array<{ name: string; tvl: number; tokenSymbol?: string }>;
      const qLower = query.toLowerCase();
      const matched = chains.find(
        (c) =>
          matchesWholeWord(qLower, c.name) ||
          (c.tokenSymbol ? matchesWholeWord(qLower, c.tokenSymbol) : false)
      );
      if (matched) {
        telemetry.matchedChainTvlUsd = Math.round(matched.tvl);
        telemetry.matchedChain = matched.name;
        (telemetry.sources as string[]).push('DeFiLlama Chains API');
      }
    }
  } catch {
    // Best-effort live enrichment
  }

  return telemetry;
}

export async function runDeepResearch(
  env: AppBindings,
  query: string
): Promise<{
  topicTag: string;
  verdictBadge: string;
  xSentimentScore: number;
  keyRisks: string[];
  summaryMd: string;
  telemetry: Record<string, unknown>;
  provider: string;
}> {
  const hasLiveX = Boolean(env.XAI_API_KEY);
  const telemetry = await fetchLiveTelemetry(query, hasLiveX);
  const prompt = `Conduct an objective, sharp AI x Blockchain research brief on the subject delimited below.
<subject>${query.replace(/[<>]/g, '')}</subject>
Live Telemetry Snapshot (verified HTTP fetch): ${JSON.stringify(telemetry)}

Return ONLY valid JSON with these exact keys (no markdown fences):
{
  "topicTag": "Short 2-3 word category e.g. DEPIN COMPUTE or AGENT INFRA",
  "verdictBadge": "One of: SUBSTANTIVE SIGNAL, MIXED EXECUTION, HIGH HYPE / LOW PROOF, EARLY EXPERIMENTAL, STRUCTURAL RISK",
  "xSentimentScore": 0-100 integer reflecting realistic analyst/community posture vs fundamentals,
  "keyRisks": ["Risk 1 (concise sentence)", "Risk 2 (concise sentence)", "Risk 3 (concise sentence)"],
  "summaryMd": "Structured Markdown (~350-450 words) with headings: ## Executive Verdict, ## Architecture & Unit Economics, ## Community Posture vs. Reality, ## What to Watch Next. Cite only the verified Live Telemetry figures above if present; never invent TVL or price numbers."
}`;

  let rawText = '';
  let provider = 'cloudflare:llama-3.3-70b';

  if (env.XAI_API_KEY) {
    try {
      const resp = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.XAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'grok-3-mini',
          temperature: 0.35,
          messages: [
            { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        rawText = json.choices?.[0]?.message?.content ?? '';
        provider = 'xai:grok-3-mini';
      }
    } catch {
      // Fall through
    }
  }

  if (!rawText && env.OPENAI_API_KEY) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.35,
          messages: [
            { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        rawText = json.choices?.[0]?.message?.content ?? '';
        provider = 'openai:gpt-4o-mini';
      }
    } catch {
      // Fall through
    }
  }

  if (!rawText && env.AI) {
    try {
      const res = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        messages: [
          { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
        max_tokens: 1200,
        temperature: 0.35,
      });
      rawText = extractWorkersAIText(res);
      provider = 'cloudflare:llama-3.3-70b';
    } catch (err) {
      throw new Error(`Research inference failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }

  const parsed = safeParseResearchJson(rawText, query);
  return {
    ...parsed,
    telemetry: { ...telemetry, provider, generatedBy: 'community_query' },
    provider,
  };
}

export async function generateRoastDraft(
  env: AppBindings,
  topic: string
): Promise<{
  slug: string;
  title: string;
  kicker: string;
  roastBody: string;
  verdictStamp: string;
  xHeatScore: number;
  caption: string;
  cartoonPrompt: string;
}> {
  const prompt = `Write a satirical Daily Roast editorial piece for BLOCKING (blocking.net) about: "${topic.replace(/[<>]/g, '')}".
Style: The New Yorker editorial cartoon + The Daily Show sharp critique of crypto/AI hype.
Return ONLY valid JSON (no markdown fences):
{
  "title": "Punchy satirical headline under 95 chars",
  "kicker": "ISSUE · SHORT TOPIC TAG",
  "roastBody": "130-160 words of sharp, witty English editorial roast exposing the absurdity or incentive misalignment, ending with a memorable 1-sentence punchline",
  "verdictStamp": "One of: CERTIFIED VAPOR, EXIT LIQUIDITY ALERT, ACTUALLY SHIPPING, THERMODYNAMICS VIOLATION, GOVERNANCE THEATER, INFRASTRUCTURE COPE",
  "xHeatScore": 88,
  "caption": "12-18 word deadpan New Yorker punchline spoken by a character or framing the irony",
  "cartoonPrompt": "Detailed scroll-stopping satirical artwork scene illustrating the irony of this topic for social media—pick an engaging visual format (surreal photo-meme, retro ad parody, 3D claymation diorama, or bold color comic, NOT monotonous grayscale) with one crisp quoted speech balloon or 1-3 word prop label"
}`;

  let raw = '';
  if (env.XAI_API_KEY) {
    const r = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.XAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'grok-3-mini',
        temperature: 0.7,
        messages: [
          { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (r?.ok) {
      const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
      raw = j.choices?.[0]?.message?.content ?? '';
    }
  }

  if (!raw && env.OPENAI_API_KEY) {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.7,
        messages: [
          { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (r?.ok) {
      const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
      raw = j.choices?.[0]?.message?.content ?? '';
    }
  }

  if (!raw && env.AI) {
    const r = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      messages: [
        { role: 'system', content: MAX_BLOCK_SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
      max_tokens: 750,
      temperature: 0.7,
    });
    raw = extractWorkersAIText(r);
  }

  const parsed = safeParseJsonObject(raw);
  const title = typeof parsed?.title === 'string' ? parsed.title : `The Market Discovers Another Way to Monetize "${topic}"`;
  return {
    slug: `${slugify(title).slice(0, 48)}-${Date.now().toString(36).slice(-4)}`,
    title,
    kicker: typeof parsed?.kicker === 'string' ? parsed.kicker : 'DAILY ROAST · AI × CRYPTO',
    roastBody:
      typeof parsed?.roastBody === 'string'
        ? parsed.roastBody
        : `Another week, another pitch deck insisting that "${topic}" requires a sovereign token, three Discord moderators, and a roadmap stretching into the next geological epoch.`,
    verdictStamp: typeof parsed?.verdictStamp === 'string' ? parsed.verdictStamp : 'CERTIFIED VAPOR',
    xHeatScore: typeof parsed?.xHeatScore === 'number' ? parsed.xHeatScore : 86,
    caption:
      typeof parsed?.caption === 'string'
        ? parsed.caption
        : `The pitch deck still has zero live users, so we gave "${topic}" a whitepaper and a three-year cliff.`,
    cartoonPrompt:
      typeof parsed?.cartoonPrompt === 'string'
        ? parsed.cartoonPrompt
        : `High-contrast surreal pop-art / photo-satire meme illustration mocking ${topic} with vibrant color, exaggerated comedic physics, and a crisp quoted speech balloon`,
  };
}

export async function generateCartoonImageToR2(
  env: AppBindings,
  slug: string,
  cartoonPrompt: string
): Promise<{ r2Key: string; provider: string } | null> {
  const styledPrompt = `${cartoonPrompt}. Composition: 16:9 social-feed-ready editorial satire with vivid visual contrast, expressive caricature/comedy, and crisp legible typography for any quoted speech balloons or prop labels.`;

  let bytes: Uint8Array | null = null;
  let contentType = 'image/png';
  let ext = 'png';
  let provider = 'none';

  if (env.OPENAI_API_KEY) {
    try {
      const resp = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-image-1',
          prompt: styledPrompt.slice(0, 1000),
          size: '1536x1024',
          n: 1,
        }),
        signal: AbortSignal.timeout(35000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { data?: Array<{ b64_json?: string }> };
        const b64 = json.data?.[0]?.b64_json;
        if (b64) {
          bytes = base64ToUint8Array(b64);
          provider = 'openai:gpt-image-1';
        }
      }
    } catch {
      // Fall back to Workers AI Flux
    }
  }

  if (!bytes && env.AI) {
    const result = (await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt: styledPrompt.slice(0, 1000),
      steps: 4,
    })) as unknown;

    if (result && typeof result === 'object' && 'image' in result && typeof (result as { image: unknown }).image === 'string') {
      bytes = base64ToUint8Array((result as { image: string }).image);
      contentType = 'image/jpeg';
      ext = 'jpg';
      provider = 'cloudflare:flux-1-schnell';
    } else if (result instanceof Uint8Array) {
      bytes = result;
      contentType = 'image/png';
      ext = 'png';
      provider = 'cloudflare:flux-1-schnell';
    } else if (result instanceof ReadableStream) {
      const buf = await new Response(result).arrayBuffer();
      bytes = new Uint8Array(buf);
      contentType = 'image/png';
      ext = 'png';
      provider = 'cloudflare:flux-1-schnell';
    }
  }

  if (!bytes || !env.MEDIA) return null;

  const r2Key = `cartoons/${slug}.${ext}`;
  await env.MEDIA.put(r2Key, bytes, {
    httpMetadata: {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });

  return { r2Key, provider };
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:image\/\w+;base64,/, '');
  const bin = atob(clean);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    arr[i] = bin.charCodeAt(i);
  }
  return arr;
}

function extractWorkersAIText(result: unknown): string {
  if (typeof result === 'string') return result;
  if (result && typeof result === 'object') {
    const obj = result as Record<string, unknown>;
    if (typeof obj.response === 'string') return obj.response;
    if (Array.isArray(obj.choices) && obj.choices[0]?.message?.content) {
      return String(obj.choices[0].message.content);
    }
  }
  return '';
}

function safeParseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const VALID_VERDICTS = new Set([
  'SUBSTANTIVE SIGNAL',
  'MIXED EXECUTION',
  'HIGH HYPE / LOW PROOF',
  'EARLY EXPERIMENTAL',
  'STRUCTURAL RISK',
]);

function safeParseResearchJson(raw: string, query: string) {
  const obj = safeParseJsonObject(raw);
  if (obj && typeof obj.summaryMd === 'string') {
    const rawVerdict = typeof obj.verdictBadge === 'string' ? obj.verdictBadge.toUpperCase().trim() : '';
    const verdictBadge = VALID_VERDICTS.has(rawVerdict) ? rawVerdict : 'EARLY EXPERIMENTAL';
    const score = typeof obj.xSentimentScore === 'number' && Number.isFinite(obj.xSentimentScore)
      ? Math.max(0, Math.min(100, Math.round(obj.xSentimentScore)))
      : 55;
    return {
      topicTag: typeof obj.topicTag === 'string' ? obj.topicTag.toUpperCase().slice(0, 32) : 'AI × WEB3',
      verdictBadge,
      xSentimentScore: score,
      keyRisks: Array.isArray(obj.keyRisks)
        ? obj.keyRisks.map(String).slice(0, 3)
        : ['Execution risk remains high relative to valuation.', 'Token incentives may outpace organic demand.', 'Liquidity concentration requires caution.'],
      summaryMd: obj.summaryMd,
    };
  }
  return {
    topicTag: 'AI × WEB3',
    verdictBadge: 'EARLY EXPERIMENTAL',
    xSentimentScore: 52,
    keyRisks: [
      'Unverified production demand outside token-subsidized incentives.',
      'Smart-contract and model-custody attack surfaces remain active.',
      'High narrative correlation with broader AI equity cycles.',
    ],
    summaryMd: `## Executive Verdict\n\nInitial synthesis on **${query}** indicates early-stage experimentation with active community debate.\n\n## Architecture & Unit Economics\n\n${raw.slice(0, 1400) || 'Evaluate verified on-chain fee revenue and reproducible benchmarks before sizing exposure.'}`,
  };
}

function singleShotSSE(encoder: TextEncoder, text: string, provider: string): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token: text })}\n\n`));
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, provider })}\n\n`));
      controller.close();
    },
  });
}

function normalizeOpenAISSEStream(body: ReadableStream<Uint8Array>, provider: string): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  const reader = body.getReader();

  return new ReadableStream({
    async start(controller) {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> };
              const token = parsed.choices?.[0]?.delta?.content;
              if (token) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token })}\n\n`));
              }
            } catch {
              // Ignore partial chunks
            }
          }
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, provider })}\n\n`));
      } finally {
        controller.close();
      }
    },
    cancel() {
      void reader.cancel();
    },
  });
}

function normalizeWorkersAISSEStream(body: ReadableStream<Uint8Array>, provider: string): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  const reader = body.getReader();

  return new ReadableStream({
    async start(controller) {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload) as { response?: string };
              if (parsed.response) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token: parsed.response })}\n\n`));
              }
            } catch {
              // Ignore partial chunks
            }
          }
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, provider })}\n\n`));
      } finally {
        controller.close();
      }
    },
    cancel() {
      void reader.cancel();
    },
  });
}
