import {
  resolveModelCapabilities,
  type ConversationTurn,
  type JsonSchemaSpec,
  type ModelCandidateSpec,
  type ReasoningEffort,
} from '../config';
import {
  composeAbortSignal,
  createFirstTokenGatedStream,
  singleFrameSSE,
  type ParsedSseLine,
} from '../sse';

export interface WorkersAIRequestOptions {
  ai: Ai;
  spec: ModelCandidateSpec;
  systemPrompt: string;
  messages: ConversationTurn[];
  effort?: ReasoningEffort;
  temperature?: number;
  maxOutputTokens?: number;
  jsonSchema?: JsonSchemaSpec;
  signal?: AbortSignal;
}

function clampReasoningEffort(effort?: ReasoningEffort): 'low' | 'medium' | 'high' {
  if (effort === 'high') return 'high';
  if (effort === 'medium') return 'medium';
  return 'low';
}

export function extractWorkersAIText(result: unknown): string {
  if (typeof result === 'string') return result;
  if (!result || typeof result !== 'object') return '';
  const obj = result as Record<string, unknown>;

  if (typeof obj.response === 'string' && obj.response.trim()) {
    return obj.response;
  }
  if (obj.response !== null && typeof obj.response === 'object') {
    const serialized = JSON.stringify(obj.response);
    if (serialized && serialized !== '{}' && serialized !== '[]') {
      return serialized;
    }
  }
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text;
  }
  if (Array.isArray(obj.choices) && obj.choices[0]?.message?.content) {
    return String(obj.choices[0].message.content);
  }
  if (Array.isArray(obj.output)) {
    const parts: string[] = [];
    for (const item of obj.output as Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>) {
      if (item?.type === 'reasoning') continue;
      for (const c of item?.content ?? []) {
        if ((c?.type === 'output_text' || c?.type === 'text') && typeof c.text === 'string') {
          parts.push(c.text);
        }
      }
    }
    if (parts.length > 0) return parts.join('');
  }
  return '';
}

export function buildWorkersAIInput(opts: WorkersAIRequestOptions, stream: boolean): Record<string, unknown> {
  const caps = resolveModelCapabilities('workers-ai', opts.spec.model);
  const fullMessages = [
    { role: 'system', content: opts.systemPrompt },
    ...opts.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const payload: Record<string, unknown> = {
    messages: fullMessages,
    max_tokens: Math.max(opts.maxOutputTokens ?? 950, caps.minReasoningMaxTokens),
    stream,
  };

  if (caps.supportsReasoningEffort) {
    payload.reasoning_effort = clampReasoningEffort(opts.effort ?? opts.spec.defaultEffort);
  } else if (typeof opts.temperature === 'number') {
    payload.temperature = opts.temperature;
  }

  if (opts.jsonSchema && !stream) {
    payload.response_format =
      caps.schemaMode === 'workers-wrapped'
        ? {
            type: 'json_schema',
            json_schema: {
              name: opts.jsonSchema.name,
              strict: true,
              schema: opts.jsonSchema.schema,
            },
          }
        : {
            type: 'json_schema',
            json_schema: opts.jsonSchema.schema,
          };
  }

  return payload;
}

function withAbortAndTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason instanceof Error
        ? signal.reason
        : new Error('Client aborted Workers AI request')
    );
  }
  let timer: ReturnType<typeof setTimeout> | null = null;

  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Workers AI timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    const handleAbort = () =>
      reject(
        signal?.reason instanceof Error
          ? signal.reason
          : new Error('Client aborted Workers AI request')
      );
    if (signal) signal.addEventListener('abort', handleAbort, { once: true });

    promise
      .then(resolve, reject)
      .finally(() => {
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', handleAbort);
      });
  });
}

type WorkersAIRunFn = (
  model: string,
  input: Record<string, unknown>,
  options?: { signal?: AbortSignal }
) => Promise<unknown>;

export async function runWorkersAI(opts: WorkersAIRequestOptions): Promise<{ text: string }> {
  const timeoutMs = opts.spec.timeoutMs ?? 25_000;
  const payload = buildWorkersAIInput(opts, false);
  const { signal, cleanup } = composeAbortSignal(timeoutMs, opts.signal);
  try {
    const res = await withAbortAndTimeout(
      (opts.ai.run as WorkersAIRunFn)(opts.spec.model, payload, { signal }),
      timeoutMs,
      signal
    );
    const text = extractWorkersAIText(res);
    if (!text.trim()) {
      throw new Error(`Workers AI (${opts.spec.model}) returned empty output`);
    }
    return { text };
  } finally {
    cleanup();
  }
}

export function parseWorkersAISSELine(line: string): ParsedSseLine {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return {};
  const dataStr = trimmed.slice(5).trim();
  if (!dataStr || dataStr === '[DONE]') return { done: dataStr === '[DONE]' };
  try {
    const parsed = JSON.parse(dataStr) as {
      type?: string;
      response?: string;
      delta?: string;
      choices?: Array<{ delta?: { content?: string } }>;
    };
    if (typeof parsed.response === 'string' && parsed.response.length > 0) {
      return { delta: parsed.response };
    }
    const choiceDelta = parsed.choices?.[0]?.delta?.content;
    if (typeof choiceDelta === 'string' && choiceDelta.length > 0) {
      return { delta: choiceDelta };
    }
    if (parsed.type === 'response.output_text.delta' && typeof parsed.delta === 'string' && parsed.delta.length > 0) {
      return { delta: parsed.delta };
    }
    if (parsed.type === 'response.completed') {
      return { done: true };
    }
  } catch {
    // Ignore malformed partial chunk
  }
  return {};
}

export async function openWorkersAIStream(
  opts: WorkersAIRequestOptions
): Promise<ReadableStream<Uint8Array>> {
  const ttfbTimeoutMs = opts.spec.timeoutMs ?? 25_000;
  const payload = buildWorkersAIInput(opts, true);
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

  let rawResult: unknown;
  const startedAt = Date.now();
  const initTimer = setTimeout(() => {
    upstreamAbort.abort(new Error(`Workers AI timeout after ${ttfbTimeoutMs}ms`));
  }, ttfbTimeoutMs);
  try {
    rawResult = await withAbortAndTimeout(
      (opts.ai.run as WorkersAIRunFn)(opts.spec.model, payload, { signal: upstreamAbort.signal }),
      ttfbTimeoutMs,
      upstreamAbort.signal
    );
  } catch (err) {
    if (!upstreamAbort.signal.aborted) {
      upstreamAbort.abort(err instanceof Error ? err : new Error(String(err)));
    }
    cleanupListener();
    throw err;
  } finally {
    clearTimeout(initTimer);
  }

  if (!(rawResult instanceof ReadableStream)) {
    cleanupListener();
    const text = extractWorkersAIText(rawResult);
    if (!text.trim()) {
      throw new Error(`Workers AI (${opts.spec.model}) returned empty non-stream response`);
    }
    return singleFrameSSE(text, {
      provider: opts.spec.id,
      tier: opts.spec.tier,
      model: opts.spec.model,
      webSearchUsed: false,
    });
  }

  const remainingTtfbMs = Math.max(1, ttfbTimeoutMs - (Date.now() - startedAt));

  return createFirstTokenGatedStream({
    upstream: rawResult as ReadableStream<Uint8Array>,
    parseLine: parseWorkersAISSELine,
    externalSignal: opts.signal,
    upstreamAbort,
    ttfbTimeoutMs: remainingTtfbMs,
    terminalMeta: () => ({
      provider: opts.spec.id,
      tier: opts.spec.tier,
      model: opts.spec.model,
      webSearchUsed: false,
    }),
    onCleanup: cleanupListener,
  });
}
