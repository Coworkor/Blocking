import { consumeGlobalTier1Budget, refundGlobalTier1Budget } from '../db/quotas';
import type { AppBindings } from '../types';
import {
  isCandidateAvailable,
  resolveAIRoutingConfig,
  type CitationSource,
  type ConversationTurn,
  type JsonSchemaSpec,
  type ModelCandidateSpec,
  type ReasoningEffort,
  type TaskClass,
} from './config';
import { openOpenAIResponseStream, runOpenAIResponse } from './providers/openai-responses';
import { openWorkersAIStream, runWorkersAI } from './providers/workers-ai';
import { singleFrameSSE } from './sse';

export class AllTiersFailedError extends Error {
  readonly code = 'UPSTREAM_UNAVAILABLE';
  constructor(message: string) {
    super(message);
    this.name = 'AllTiersFailedError';
  }
}

export interface RoutedTaskRequest {
  systemPrompt: string;
  messages: ConversationTurn[];
  taskClass?: TaskClass;
  costWeight?: number;
  preferTier2Only?: boolean;
  effort?: ReasoningEffort;
  temperature?: number;
  maxOutputTokens?: number;
  enableWebSearch?: boolean;
  maxToolCalls?: number;
  jsonSchema?: JsonSchemaSpec;
  signal?: AbortSignal;
  waitUntil?: (p: Promise<unknown>) => void;
}

export interface RoutedTextResult {
  text: string;
  sources: CitationSource[];
  provider: string;
  model: string;
  tier: 'tier1' | 'tier2';
  webSearchUsed: boolean;
  circuitBreakerTripped: boolean;
}

export interface RoutedStreamResult {
  stream: ReadableStream<Uint8Array>;
  provider: string;
  model: string;
  tier: 'tier1' | 'tier2';
  webSearchUsed: boolean;
  circuitBreakerTripped: boolean;
}

interface ResolvedTierPlan {
  tier1Candidates: ModelCandidateSpec[];
  tier2Candidates: ModelCandidateSpec[];
  circuitBreakerTripped: boolean;
  reservation: { dateUtc: string; weight: number } | null;
}

async function resolveTierPlan(
  env: Partial<AppBindings> | undefined,
  req: RoutedTaskRequest
): Promise<ResolvedTierPlan> {
  const routing = resolveAIRoutingConfig(env);
  const availableTier2 = routing.tier2.filter((c) => isCandidateAvailable(env, c));

  if (req.preferTier2Only) {
    return {
      tier1Candidates: [],
      tier2Candidates: availableTier2,
      circuitBreakerTripped: false,
      reservation: null,
    };
  }

  const availableTier1 = routing.tier1.filter((c) => isCandidateAvailable(env, c));
  if (availableTier1.length === 0) {
    return {
      tier1Candidates: [],
      tier2Candidates: availableTier2,
      circuitBreakerTripped: false,
      reservation: null,
    };
  }

  const weight = Math.max(1, Math.floor(req.costWeight ?? (req.enableWebSearch ? 6 : 1)));
  const cb = await consumeGlobalTier1Budget(env?.DB, routing.tier1DailyLimit, weight);
  if (!cb.allowed) {
    console.warn(
      JSON.stringify({
        event: 'ai_tier1_circuit_breaker_denied',
        taskClass: req.taskClass ?? 'general',
        used: cb.used,
        limit: cb.limit,
        degraded: Boolean(cb.degraded),
      })
    );
    return {
      tier1Candidates: [],
      tier2Candidates: availableTier2,
      circuitBreakerTripped: true,
      reservation: null,
    };
  }

  return {
    tier1Candidates: availableTier1,
    tier2Candidates: availableTier2,
    circuitBreakerTripped: false,
    reservation: { dateUtc: cb.dateUtc, weight },
  };
}

async function invokeCandidateText(
  env: Partial<AppBindings>,
  spec: ModelCandidateSpec,
  req: RoutedTaskRequest
): Promise<{ text: string; sources: CitationSource[]; webSearchUsed: boolean }> {
  if (spec.provider === 'openai' && env.OPENAI_API_KEY) {
    const useSearch = Boolean(req.enableWebSearch && spec.allowWebSearch !== false);
    const out = await runOpenAIResponse({
      apiKey: env.OPENAI_API_KEY,
      spec,
      systemPrompt: req.systemPrompt,
      messages: req.messages,
      effort: req.effort,
      temperature: req.temperature,
      maxOutputTokens: req.maxOutputTokens,
      enableWebSearch: useSearch,
      maxToolCalls: req.maxToolCalls,
      jsonSchema: req.jsonSchema,
      signal: req.signal,
    });
    return { ...out, webSearchUsed: useSearch };
  }

  if (spec.provider === 'workers-ai' && env.AI) {
    const res = await runWorkersAI({
      ai: env.AI,
      spec,
      systemPrompt: req.systemPrompt,
      messages: req.messages,
      effort: req.effort,
      temperature: req.temperature,
      maxOutputTokens: req.maxOutputTokens,
      jsonSchema: req.jsonSchema,
      signal: req.signal,
    });
    return { text: res.text, sources: [], webSearchUsed: false };
  }

  throw new Error(`Candidate ${spec.id} is missing credentials`);
}

async function invokeCandidateStream(
  env: Partial<AppBindings>,
  spec: ModelCandidateSpec,
  req: RoutedTaskRequest
): Promise<{ stream: ReadableStream<Uint8Array>; webSearchUsed: boolean }> {
  if (spec.provider === 'openai' && env.OPENAI_API_KEY) {
    const useSearch = Boolean(req.enableWebSearch && spec.allowWebSearch !== false);
    const stream = await openOpenAIResponseStream({
      apiKey: env.OPENAI_API_KEY,
      spec,
      systemPrompt: req.systemPrompt,
      messages: req.messages,
      effort: req.effort,
      temperature: req.temperature,
      maxOutputTokens: req.maxOutputTokens,
      enableWebSearch: useSearch,
      maxToolCalls: req.maxToolCalls,
      signal: req.signal,
    });
    return { stream, webSearchUsed: useSearch };
  }

  if (spec.provider === 'workers-ai' && env.AI) {
    const stream = await openWorkersAIStream({
      ai: env.AI,
      spec,
      systemPrompt: req.systemPrompt,
      messages: req.messages,
      effort: req.effort,
      temperature: req.temperature,
      maxOutputTokens: req.maxOutputTokens,
      signal: req.signal,
    });
    return { stream, webSearchUsed: false };
  }

  throw new Error(`Candidate ${spec.id} is missing credentials`);
}

export async function executeRoutedTextTask(
  env: Partial<AppBindings> | undefined,
  req: RoutedTaskRequest
): Promise<RoutedTextResult> {
  if (!env) {
    throw new AllTiersFailedError('Runtime bindings unavailable');
  }
  const plan = await resolveTierPlan(env, req);
  const totalCandidates = plan.tier1Candidates.length + plan.tier2Candidates.length;
  if (totalCandidates === 0) {
    throw new AllTiersFailedError('No AI providers configured in Tier 1 or Tier 2');
  }

  const errors: string[] = [];

  for (const spec of plan.tier1Candidates) {
    if (req.signal?.aborted) {
      if (plan.reservation) {
        const p = refundGlobalTier1Budget(env.DB, plan.reservation.dateUtc, plan.reservation.weight);
        req.waitUntil?.(p);
        await p;
      }
      throw new Error('Client aborted AI request');
    }
    try {
      const out = await invokeCandidateText(env, spec, req);
      return {
        text: out.text,
        sources: out.sources,
        provider: spec.id,
        model: spec.model,
        tier: 'tier1',
        webSearchUsed: out.webSearchUsed,
        circuitBreakerTripped: plan.circuitBreakerTripped,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${spec.id}: ${msg}`);
      console.warn(
        JSON.stringify({ event: 'ai_candidate_failed', tier: 'tier1', provider: spec.id, error: msg })
      );
    }
  }

  // ALL Tier 1 candidates failed pre-billing -> roll back global Tier 1 budget atomically!
  if (plan.reservation && plan.tier1Candidates.length > 0) {
    const p = refundGlobalTier1Budget(env.DB, plan.reservation.dateUtc, plan.reservation.weight);
    req.waitUntil?.(p);
    await p;
  }

  for (const spec of plan.tier2Candidates) {
    if (req.signal?.aborted) {
      throw new Error('Client aborted AI request');
    }
    try {
      const out = await invokeCandidateText(env, spec, req);
      return {
        text: out.text,
        sources: out.sources,
        provider: spec.id,
        model: spec.model,
        tier: 'tier2',
        webSearchUsed: false,
        circuitBreakerTripped: plan.circuitBreakerTripped,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${spec.id}: ${msg}`);
      console.warn(
        JSON.stringify({ event: 'ai_candidate_failed', tier: 'tier2', provider: spec.id, error: msg })
      );
    }
  }

  throw new AllTiersFailedError(`All configured AI model tiers failed (${errors.join(' | ')})`);
}

export async function executeRoutedStreamingTask(
  env: Partial<AppBindings> | undefined,
  req: RoutedTaskRequest,
  localPreviewMessage: string
): Promise<RoutedStreamResult> {
  // Only return local preview when NO inference or DB bindings exist (bare CLI inspection)
  if (!env || (!env.DB && !env.AI && !env.OPENAI_API_KEY)) {
    return {
      stream: singleFrameSSE(localPreviewMessage, {
        provider: 'local-preview',
        tier: 'preview',
        webSearchUsed: false,
      }),
      provider: 'local-preview',
      model: 'local-preview',
      tier: 'tier2',
      webSearchUsed: false,
      circuitBreakerTripped: false,
    };
  }

  const plan = await resolveTierPlan(env, req);
  if (plan.tier1Candidates.length === 0 && plan.tier2Candidates.length === 0) {
    throw new AllTiersFailedError('No AI providers configured in Tier 1 or Tier 2');
  }

  const errors: string[] = [];

  for (const spec of plan.tier1Candidates) {
    if (req.signal?.aborted) {
      if (plan.reservation) {
        const p = refundGlobalTier1Budget(env.DB, plan.reservation.dateUtc, plan.reservation.weight);
        req.waitUntil?.(p);
        await p;
      }
      throw new Error('Client aborted streaming AI request');
    }
    try {
      const out = await invokeCandidateStream(env, spec, req);
      return {
        stream: out.stream,
        provider: spec.id,
        model: spec.model,
        tier: 'tier1',
        webSearchUsed: out.webSearchUsed,
        circuitBreakerTripped: plan.circuitBreakerTripped,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${spec.id}: ${msg}`);
      console.warn(
        JSON.stringify({ event: 'ai_stream_candidate_failed', tier: 'tier1', provider: spec.id, error: msg })
      );
    }
  }

  // ALL Tier 1 candidates failed before emitting first token -> roll back global Tier 1 budget!
  if (plan.reservation && plan.tier1Candidates.length > 0) {
    const p = refundGlobalTier1Budget(env.DB, plan.reservation.dateUtc, plan.reservation.weight);
    req.waitUntil?.(p);
    await p;
  }

  for (const spec of plan.tier2Candidates) {
    if (req.signal?.aborted) {
      throw new Error('Client aborted streaming AI request');
    }
    try {
      const out = await invokeCandidateStream(env, spec, req);
      return {
        stream: out.stream,
        provider: spec.id,
        model: spec.model,
        tier: 'tier2',
        webSearchUsed: false,
        circuitBreakerTripped: plan.circuitBreakerTripped,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${spec.id}: ${msg}`);
      console.warn(
        JSON.stringify({ event: 'ai_stream_candidate_failed', tier: 'tier2', provider: spec.id, error: msg })
      );
    }
  }

  throw new AllTiersFailedError(`All configured AI model tiers failed (${errors.join(' | ')})`);
}
