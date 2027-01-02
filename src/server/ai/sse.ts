export interface ParsedSseLine {
  delta?: string;
  done?: boolean;
  fatalError?: string;
}

export function composeAbortSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const onExternal = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternal, { once: true });
    }
  }
  const timer = setTimeout(() => {
    controller.abort(new Error(`Timeout after ${timeoutMs}ms`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternal);
      }
    },
  };
}

export function singleFrameSSE(
  text: string,
  meta: Record<string, unknown>
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (text) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token: text })}\n\n`));
      }
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, ...meta })}\n\n`));
      controller.close();
    },
  });
}

/**
 * Shared first-token-gated SSE pipeline for all streaming AI providers.
 * Guarantees:
 * - Pre-first-token failures & TTFB timeouts reject BEFORE returning the stream so routers can fail over.
 * - Honors `parsed.done` in BOTH pre-first-token and post-first-token loops (no hanging sockets).
 * - Flushes trailing UTF-8 bytes & final partial SSE line at EOF.
 * - Properly cleans up timers, listeners, and upstream reader on cancel().
 */
export async function createFirstTokenGatedStream(opts: {
  upstream: ReadableStream<Uint8Array>;
  parseLine: (line: string) => ParsedSseLine;
  externalSignal?: AbortSignal;
  upstreamAbort?: AbortController;
  ttfbTimeoutMs: number;
  maxDurationMs?: number;
  terminalMeta: () => Record<string, unknown>;
  onCleanup?: () => void;
}): Promise<ReadableStream<Uint8Array>> {
  const reader = opts.upstream.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const maxDurationMs = opts.maxDurationMs ?? 65_000;

  let buffer = '';
  let firstToken = '';
  let finishedEarly = false;
  let cleaned = false;

  let ttfbTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    opts.upstreamAbort?.abort(new Error('Upstream TTFB timeout'));
  }, opts.ttfbTimeoutMs);
  let maxTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (ttfbTimer) {
      clearTimeout(ttfbTimer);
      ttfbTimer = null;
    }
    if (maxTimer) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
    opts.onCleanup?.();
  };

  const ttfbDeadline = Date.now() + opts.ttfbTimeoutMs;

  const raceWithDeadlineAndAbort = async <T>(p: Promise<T>): Promise<T> => {
    const remainingMs = Math.max(0, ttfbDeadline - Date.now());
    if (opts.externalSignal?.aborted) {
      throw new Error('Client aborted AI stream');
    }
    if (remainingMs <= 0) {
      opts.upstreamAbort?.abort(new Error('Upstream TTFB timeout'));
      throw new Error(`Stream TTFB timeout (${opts.ttfbTimeoutMs}ms)`);
    }
    let localTimer: ReturnType<typeof setTimeout> | null = null;
    let onAbort: (() => void) | null = null;
    try {
      return await Promise.race([
        p,
        new Promise<never>((_, reject) => {
          localTimer = setTimeout(() => {
            opts.upstreamAbort?.abort(new Error('Upstream TTFB timeout'));
            reject(new Error(`Stream TTFB timeout (${opts.ttfbTimeoutMs}ms)`));
          }, remainingMs);
          if (opts.externalSignal) {
            onAbort = () => {
              opts.upstreamAbort?.abort(opts.externalSignal?.reason);
              reject(new Error('Client aborted AI stream'));
            };
            opts.externalSignal.addEventListener('abort', onAbort, { once: true });
          }
        }),
      ]);
    } finally {
      if (localTimer) clearTimeout(localTimer);
      if (opts.externalSignal && onAbort) {
        opts.externalSignal.removeEventListener('abort', onAbort);
      }
    }
  };

  try {
    while (!firstToken && !finishedEarly) {
      if (opts.externalSignal?.aborted) {
        throw new Error('Client aborted AI stream');
      }
      const { value, done } = await raceWithDeadlineAndAbort(reader.read());
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          const tail = opts.parseLine(buffer);
          if (tail.fatalError) throw new Error(tail.fatalError);
          if (tail.delta) firstToken += tail.delta;
        }
        finishedEarly = true;
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const parsed = opts.parseLine(line);
        if (parsed.fatalError) throw new Error(parsed.fatalError);
        if (parsed.delta) firstToken += parsed.delta;
        if (parsed.done) {
          finishedEarly = true;
          break;
        }
      }
    }
  } catch (err) {
    cleanup();
    await reader.cancel().catch(() => undefined);
    throw err;
  }

  if (!firstToken) {
    cleanup();
    await reader.cancel().catch(() => undefined);
    throw new Error('Upstream stream closed before emitting first token');
  }

  if (ttfbTimer) {
    clearTimeout(ttfbTimer);
    ttfbTimer = null;
  }
  let closed = false;
  let timedOut = false;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      const safeClose = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      const emitTimeoutAndClose = async () => {
        if (closed) return;
        timedOut = true;
        opts.upstreamAbort?.abort(new Error('Upstream max stream duration exceeded'));
        safeEnqueue(
          `data: ${JSON.stringify({
            error: 'Stream exceeded maximum duration.',
            interrupted: true,
            done: true,
            ...opts.terminalMeta(),
          })}\n\n`
        );
        cleanup();
        await reader.cancel().catch(() => undefined);
        safeClose();
      };

      maxTimer = setTimeout(() => {
        void emitTimeoutAndClose();
      }, maxDurationMs);

      safeEnqueue(`data: ${JSON.stringify({ token: firstToken })}\n\n`);

      if (finishedEarly) {
        safeEnqueue(`data: ${JSON.stringify({ done: true, ...opts.terminalMeta() })}\n\n`);
        cleanup();
        safeClose();
        return;
      }

      try {
        let streamDone = false;
        while (!closed && !timedOut && !streamDone) {
          const { value, done } = await reader.read();
          if (timedOut || closed) break;
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              const tail = opts.parseLine(buffer);
              if (tail.fatalError) {
                safeEnqueue(
                  `data: ${JSON.stringify({
                    error: tail.fatalError,
                    interrupted: true,
                    done: true,
                    ...opts.terminalMeta(),
                  })}\n\n`
                );
                return;
              }
              if (tail.delta) {
                safeEnqueue(`data: ${JSON.stringify({ token: tail.delta })}\n\n`);
              }
            }
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            if (timedOut || closed) break;
            const parsed = opts.parseLine(line);
            if (parsed.fatalError) {
              safeEnqueue(
                `data: ${JSON.stringify({
                  error: parsed.fatalError,
                  interrupted: true,
                  done: true,
                  ...opts.terminalMeta(),
                })}\n\n`
              );
              return;
            }
            if (parsed.delta) {
              safeEnqueue(`data: ${JSON.stringify({ token: parsed.delta })}\n\n`);
            }
            if (parsed.done) {
              streamDone = true;
              break;
            }
          }
        }

        if (!timedOut && !closed) {
          safeEnqueue(`data: ${JSON.stringify({ done: true, ...opts.terminalMeta() })}\n\n`);
        }
      } catch {
        if (!timedOut && !closed) {
          safeEnqueue(
            `data: ${JSON.stringify({
              error: 'Stream interrupted mid-generation.',
              interrupted: true,
              done: true,
              ...opts.terminalMeta(),
            })}\n\n`
          );
        }
      } finally {
        cleanup();
        await reader.cancel().catch(() => undefined);
        safeClose();
      }
    },
    cancel() {
      closed = true;
      cleanup();
      opts.upstreamAbort?.abort(new Error('Client canceled stream'));
      void reader.cancel().catch(() => undefined);
    },
  });
}

/**
 * Wraps a stage-emitting async workflow in an SSE ReadableStream that aborts cleanly on cancel().
 */
export function createStageSSEStream(
  runAbort: AbortController,
  runner: (emit: (payload: Record<string, unknown>) => void) => Promise<void>,
  opts?: { waitUntil?: (p: Promise<unknown>) => void }
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let closed = false;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (payload: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const task = (async () => {
        try {
          await runner(emit);
        } catch {
          emit({
            stage: 'error',
            code: 'UPSTREAM_UNAVAILABLE',
            error: 'Research pipeline failed',
          });
        } finally {
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // already closed
            }
          }
        }
      })();
      opts?.waitUntil?.(task.catch(() => undefined));
      return task;
    },
    cancel() {
      closed = true;
      runAbort.abort(new Error('Client closed SSE stream'));
    },
  });
}
