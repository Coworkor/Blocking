import { isSafeHttpsUrl } from '../../security/crypto';
import {
  resolveModelCapabilities,
  type CitationSource,
  type ConversationTurn,
  type JsonSchemaSpec,
  type ModelCandidateSpec,
  type ReasoningEffort,
} from '../config';
import { composeAbortSignal, createFirstTokenGatedStream, type ParsedSseLine } from '../sse';

export interface OpenAIRequestOptions {
  apiKey: string;
  spec: ModelCandidateSpec;
  systemPrompt: string;
  messages: ConversationTurn[];
  effort?: ReasoningEffort;
  temperature?: number;
  maxOutputTokens?: number;
  enableWebSearch?: boolean;
  maxToolCalls?: number;
  jsonSchema?: JsonSchemaSpec;
  signal?: AbortSignal;
}

export function buildOpenAIResponsesPayload(
  opts: Omit<OpenAIRequestOptions, 'apiKey' | 'signal'>,
  stream: boolean
): Record<string, unknown> {
  const caps = resolveModelCapabilities('openai', opts.spec.model);
  const effort: ReasoningEffort = opts.effort ?? opts.spec.defaultEffort ?? 'none';

  const payload: Record<string, unknown> = {
    model: opts.spec.model,
    instructions: opts.systemPrompt,
    input: opts.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
    max_output_tokens: Math.max(opts.maxOutputTokens ?? 900, caps.minReasoningMaxTokens),
    store: false,
    stream,
  };

  if (caps.supportsReasoningObject) {
    payload.reasoning = { effort };
    // OpenAI Responses API only allows `temperature` when reasoning.effort === "none"
    if (effort === 'none' && typeof opts.temperature === 'number') {
      payload.temperature = opts.temperature;
    }
  } else if (typeof opts.temperature === 'number') {
    payload.temperature = opts.temperature;
  }

  if (opts.enableWebSearch && opts.spec.allowWebSearch !== false && caps.supportsWebSearch) {
    payload.tools = [{ type: 'web_search', search_context_size: 'medium' }];
    payload.max_tool_calls = opts.maxToolCalls ?? 3;
  }

  if (opts.jsonSchema) {
    payload.text = {
      format: {
        type: 'json_schema',
        name: opts.jsonSchema.name,
        strict: true,
        schema: opts.jsonSchema.schema,
      },
    };
  }

  return payload;
}

function cleanCitationTitle(title: string | undefined, url: string): string {
  const trimmed = (title || '').trim();
  if (trimmed) return trimmed.slice(0, 110);
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return 'Primary Source';
  }
}

export function extractOpenAICitations(rawObj: unknown): CitationSource[] {
  const seen = new Set<string>();
  const out: CitationSource[] = [];

  if (!rawObj || typeof rawObj !== 'object') return out;
  const resp = rawObj as {
    output?: Array<{
      content?: Array<{
        annotations?: Array<{ type?: string; url?: string; title?: string }>;
      }>;
    }>;
  };

  for (const item of resp.output ?? []) {
    for (const part of item?.content ?? []) {
      for (const ann of part?.annotations ?? []) {
        if (ann?.type === 'url_citation' && typeof ann.url === 'string') {
          const url = ann.url.trim();
          if (isSafeHttpsUrl(url) && !seen.has(url)) {
            seen.add(url);
            out.push({ title: cleanCitationTitle(ann.title, url), url });
          }
        }
      }
    }
  }

  return out.slice(0, 10);
}

function extractOpenAIOutputText(rawObj: unknown): string {
  if (!rawObj || typeof rawObj !== 'object') return '';
  const obj = rawObj as {
    output_text?: unknown;
    output?: Array<{
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };

  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text;
  }

  const chunks: string[] = [];
  for (const item of obj.output ?? []) {
    for (const part of item?.content ?? []) {
      if ((part?.type === 'output_text' || part?.type === 'text') && typeof part.text === 'string') {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join('');
}

export async function runOpenAIResponse(
  opts: OpenAIRequestOptions
): Promise<{ text: string; sources: CitationSource[] }> {
  const timeoutMs = opts.spec.timeoutMs ?? (opts.enableWebSearch ? 32_000 : 20_000);
  const payload = buildOpenAIResponsesPayload(opts, false);
  const { signal, cleanup } = composeAbortSignal(timeoutMs, opts.signal);

  try {
    const resp = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`OpenAI Responses HTTP ${resp.status}: ${errBody.slice(0, 180)}`);
    }

    const json = (await resp.json()) as { error?: { message?: string } };
    if (json?.error?.message) {
      throw new Error(`OpenAI Responses error: ${json.error.message}`);
    }

    const text = extractOpenAIOutputText(json);
    if (!text.trim()) {
      throw new Error('OpenAI Responses returned empty output');
    }

    return { text, sources: extractOpenAICitations(json) };
  } finally {
    cleanup();
  }
}

export async function openOpenAIResponseStream(
  opts: OpenAIRequestOptions
): Promise<ReadableStream<Uint8Array>> {
  const ttfbTimeoutMs = opts.spec.timeoutMs ?? (opts.enableWebSearch ? 32_000 : 20_000);
  const payload = buildOpenAIResponsesPayload(opts, true);
  const upstreamAbort = new AbortController();

  const onExternalAbort = () => upstreamAbort.abort(opts.signal?.reason);
  if (opts.signal) {
    if (opts.signal.aborted) {
      upstreamAbort.abort(opts.signal.reason);
    } else {
      opts.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const cleanupListener = () => {
    if (opts.signal) opts.signal.removeEventListener('abort', onExternalAbort);
  };

  let resp: Response;
  const fetchTimer = setTimeout(() => upstreamAbort.abort(new Error('OpenAI TTFB timeout')), ttfbTimeoutMs);
  try {
    resp = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: upstreamAbort.signal,
    });
  } catch (err) {
    clearTimeout(fetchTimer);
    cleanupListener();
    throw err;
  }
  clearTimeout(fetchTimer);

  if (!resp.ok || !resp.body) {
    cleanupListener();
    const errBody = await resp.text().catch(() => '');
    throw new Error(`OpenAI stream HTTP ${resp.status}: ${errBody.slice(0, 180)}`);
  }

  const citationMap = new Map<string, CitationSource>();

  const parseLine = (line: string): ParsedSseLine => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return {};
    const dataStr = trimmed.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return { done: dataStr === '[DONE]' };

    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(dataStr) as Record<string, unknown>;
    } catch {
      return {};
    }

    const type = typeof evt.type === 'string' ? evt.type : '';
    if (type === 'error') {
      const errObj = evt.error as { message?: string } | undefined;
      return { fatalError: errObj?.message || 'OpenAI SSE error' };
    }
    if (type === 'response.failed') {
      const respObj = evt.response as { error?: { message?: string } } | undefined;
      return { fatalError: respObj?.error?.message || 'OpenAI response.failed' };
    }
    if (type === 'response.output_text.delta' && typeof evt.delta === 'string' && evt.delta.length > 0) {
      return { delta: evt.delta };
    }
    if (type === 'response.output_text.annotation.added' && evt.annotation && typeof evt.annotation === 'object') {
      const ann = evt.annotation as { type?: string; url?: string; title?: string };
      if (ann.type === 'url_citation' && typeof ann.url === 'string' && isSafeHttpsUrl(ann.url.trim())) {
        const cleanUrl = ann.url.trim();
        if (!citationMap.has(cleanUrl)) {
          citationMap.set(cleanUrl, { title: cleanCitationTitle(ann.title, cleanUrl), url: cleanUrl });
        }
      }
    }
    if (type === 'response.completed' && evt.response) {
      for (const c of extractOpenAICitations(evt.response)) {
        if (!citationMap.has(c.url)) citationMap.set(c.url, c);
      }
      return { done: true };
    }
    return {};
  };

  return createFirstTokenGatedStream({
    upstream: resp.body,
    parseLine,
    externalSignal: opts.signal,
    upstreamAbort,
    ttfbTimeoutMs,
    terminalMeta: () => {
      const sources = [...citationMap.values()].slice(0, 8);
      return {
        provider: opts.spec.id,
        tier: opts.spec.tier,
        model: opts.spec.model,
        webSearchUsed: Boolean(opts.enableWebSearch && opts.spec.allowWebSearch !== false),
        ...(sources.length ? { sources } : {}),
      };
    },
    onCleanup: cleanupListener,
  });
}
