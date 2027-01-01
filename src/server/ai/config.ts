import type { AppBindings } from '../types';

export type AIProviderKind = 'openai' | 'workers-ai';
export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high';
export type TaskClass = 'fast' | 'companion' | 'research' | 'roast';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface CitationSource {
  title: string;
  url: string;
}

export interface JsonSchemaSpec {
  name: string;
  schema: Record<string, unknown>;
}

export interface ModelCandidateSpec {
  id: string;
  tier: 'tier1' | 'tier2';
  provider: AIProviderKind;
  model: string;
  defaultEffort?: ReasoningEffort;
  timeoutMs?: number;
  allowWebSearch?: boolean;
}

export interface ModelCapabilities {
  supportsReasoningObject: boolean;
  supportsReasoningEffort: boolean;
  supportsWebSearch: boolean;
  schemaMode: 'openai-strict' | 'workers-wrapped' | 'workers-bare';
  minReasoningMaxTokens: number;
}

export interface AIRoutingConfig {
  tier1: ModelCandidateSpec[];
  tier2: ModelCandidateSpec[];
  tier1DailyLimit: number;
}

export const TIER1_COST_WEIGHTS = {
  companion: 1,
  companionWeb: 6,
  roast: 6,
  research: 12,
  image: 25,
} as const;

export const DEFAULT_TIER1_MODELS = 'openai:gpt-6.1-terra,openai:gpt-6-luna';
export const DEFAULT_TIER2_MODELS =
  'workers-ai:@cf/openai/gpt-oss-120b,workers-ai:@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const DEFAULT_TIER1_DAILY_LIMIT = 1500;

export const CANONICAL_BRIEF_VERDICTS = [
  'SUBSTANTIVE BUILD',
  'SHIPPING',
  'PROCEED WITH GUARDRAILS',
  'MIXED EXECUTION',
  'HIGH HYPE / LOW PROOF',
  'STRUCTURAL RISK',
] as const;

export type CanonicalBriefVerdict = (typeof CANONICAL_BRIEF_VERDICTS)[number];

export const CANONICAL_ROAST_STAMPS = [
  'CERTIFIED VAPOR',
  'INFRASTRUCTURE COPE',
  'HIGH HYPE / LOW PROOF',
  'EXIT LIQUIDITY',
  'PURE TOKENOMICS THEATER',
  'SHIPPING CODE',
] as const;

export type CanonicalRoastStamp = (typeof CANONICAL_ROAST_STAMPS)[number];

const BRIEF_VERDICT_SET = new Set<string>(CANONICAL_BRIEF_VERDICTS);
const ROAST_STAMP_SET = new Set<string>(CANONICAL_ROAST_STAMPS);
const VALID_EFFORTS = new Set<ReasoningEffort>(['none', 'minimal', 'low', 'medium', 'high']);

/**
 * Declarative model capability profiles (replaces ad-hoc string sniffing inside providers).
 */
export function resolveModelCapabilities(provider: AIProviderKind, model: string): ModelCapabilities {
  const m = model.toLowerCase();
  if (provider === 'openai') {
    const isReasoningFamily =
      m.startsWith('gpt-5') ||
      m.startsWith('gpt-6') ||
      /^o\d/.test(m) ||
      m.startsWith('codex');
    return {
      supportsReasoningObject: isReasoningFamily,
      supportsReasoningEffort: false,
      supportsWebSearch: true,
      schemaMode: 'openai-strict',
      minReasoningMaxTokens: isReasoningFamily ? 1200 : 800,
    };
  }

  // Only `@cf/openai/gpt-oss-*` declares `reasoning_effort` and OpenAI-wrapped `json_schema`
  // in `@cloudflare/workers-types`; qwen3/deepseek-r1/llama use bare JSON_Mode without `reasoning_effort`.
  const isGptOss = m.includes('gpt-oss');

  return {
    supportsReasoningObject: false,
    supportsReasoningEffort: isGptOss,
    supportsWebSearch: false,
    schemaMode: isGptOss ? 'workers-wrapped' : 'workers-bare',
    minReasoningMaxTokens: isGptOss ? 1200 : 800,
  };
}

export function normalizeBriefVerdict(raw: unknown): CanonicalBriefVerdict {
  const upper = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (BRIEF_VERDICT_SET.has(upper)) return upper as CanonicalBriefVerdict;
  if (upper.includes('SUBSTANTIVE')) return 'SUBSTANTIVE BUILD';
  if (upper.includes('SHIPPING')) return 'SHIPPING';
  if (upper.includes('GUARDRAIL') || upper.includes('PROCEED')) return 'PROCEED WITH GUARDRAILS';
  if (upper.includes('HYPE') || upper.includes('VAPOR')) return 'HIGH HYPE / LOW PROOF';
  if (upper.includes('RISK')) return 'STRUCTURAL RISK';
  return 'MIXED EXECUTION';
}

export function normalizeRoastStamp(raw: unknown): CanonicalRoastStamp {
  const upper = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (ROAST_STAMP_SET.has(upper)) return upper as CanonicalRoastStamp;
  if (upper.includes('SHIPPING')) return 'SHIPPING CODE';
  if (upper.includes('EXIT')) return 'EXIT LIQUIDITY';
  if (upper.includes('THEATER') || upper.includes('TOKENOMICS') || upper.includes('GOVERNANCE')) {
    return 'PURE TOKENOMICS THEATER';
  }
  if (upper.includes('COPE') || upper.includes('INFRA')) return 'INFRASTRUCTURE COPE';
  if (upper.includes('HYPE')) return 'HIGH HYPE / LOW PROOF';
  return 'CERTIFIED VAPOR';
}

function normalizeProvider(raw: string): AIProviderKind | null {
  const lower = raw.trim().toLowerCase();
  if (lower === 'openai') return 'openai';
  if (lower === 'workers-ai' || lower === 'workersai' || lower === 'cloudflare' || lower === 'cf') {
    return 'workers-ai';
  }
  return null;
}

export function parseModelDescriptor(
  rawInput: string | Record<string, unknown>,
  tier: 'tier1' | 'tier2'
): ModelCandidateSpec | null {
  if (typeof rawInput === 'object' && rawInput !== null) {
    const rawProv = typeof rawInput.provider === 'string' ? normalizeProvider(rawInput.provider) : null;
    const rawModel = typeof rawInput.model === 'string' ? rawInput.model.trim() : '';
    if (!rawProv || !rawModel) return null;
    const effort =
      typeof rawInput.defaultEffort === 'string' && VALID_EFFORTS.has(rawInput.defaultEffort as ReasoningEffort)
        ? (rawInput.defaultEffort as ReasoningEffort)
        : undefined;
    const timeoutMs =
      typeof rawInput.timeoutMs === 'number' && Number.isFinite(rawInput.timeoutMs) && rawInput.timeoutMs >= 1000
        ? Math.floor(rawInput.timeoutMs)
        : undefined;
    const allowWebSearch = typeof rawInput.allowWebSearch === 'boolean' ? rawInput.allowWebSearch : undefined;
    return {
      id: `${rawProv}:${rawModel}`,
      tier,
      provider: rawProv,
      model: rawModel,
      defaultEffort: effort,
      timeoutMs,
      allowWebSearch,
    };
  }

  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let base = trimmed;
  let defaultEffort: ReasoningEffort | undefined;
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx > 0 && !trimmed.slice(atIdx).includes('/')) {
    const candidateEffort = trimmed.slice(atIdx + 1).trim().toLowerCase();
    if (VALID_EFFORTS.has(candidateEffort as ReasoningEffort)) {
      defaultEffort = candidateEffort as ReasoningEffort;
      base = trimmed.slice(0, atIdx).trim();
    }
  }

  let provider: AIProviderKind | null = null;
  let model = '';

  const colonIdx = base.indexOf(':');
  if (colonIdx > 0) {
    provider = normalizeProvider(base.slice(0, colonIdx));
    model = base.slice(colonIdx + 1).trim();
  } else if (base.startsWith('@cf/') || base.startsWith('@hf/')) {
    provider = 'workers-ai';
    model = base;
  } else {
    provider = 'openai';
    model = base;
  }

  if (!provider || !model) return null;
  return {
    id: `${provider}:${model}`,
    tier,
    provider,
    model,
    ...(defaultEffort ? { defaultEffort } : {}),
  };
}

function parseDescriptorList(
  rawList: string | undefined,
  fallbackList: string,
  tier: 'tier1' | 'tier2'
): ModelCandidateSpec[] {
  const source = typeof rawList === 'string' && rawList.trim() ? rawList : fallbackList;
  const specs: ModelCandidateSpec[] = [];
  const seen = new Set<string>();
  for (const part of source.split(',')) {
    const parsed = parseModelDescriptor(part, tier);
    if (parsed && !seen.has(parsed.id)) {
      seen.add(parsed.id);
      specs.push(parsed);
    }
  }
  return specs;
}

export function resolveAIRoutingConfig(env?: Partial<AppBindings>): AIRoutingConfig {
  let tier1 = parseDescriptorList(env?.AI_TIER1_MODELS, DEFAULT_TIER1_MODELS, 'tier1');
  let tier2 = parseDescriptorList(env?.AI_TIER2_MODELS, DEFAULT_TIER2_MODELS, 'tier2');

  const rawLimit = Number(env?.AI_TIER1_DAILY_LIMIT ?? DEFAULT_TIER1_DAILY_LIMIT);
  let tier1DailyLimit =
    Number.isFinite(rawLimit) && rawLimit >= 0 ? Math.floor(rawLimit) : DEFAULT_TIER1_DAILY_LIMIT;

  if (typeof env?.AI_ROUTING_JSON === 'string' && env.AI_ROUTING_JSON.trim()) {
    try {
      const override = JSON.parse(env.AI_ROUTING_JSON) as {
        tier1?: Array<string | Record<string, unknown>>;
        tier2?: Array<string | Record<string, unknown>>;
        tier1DailyLimit?: number;
      };
      if (Array.isArray(override.tier1)) {
        const parsedT1 = override.tier1
          .map((item) => parseModelDescriptor(item, 'tier1'))
          .filter((x): x is ModelCandidateSpec => Boolean(x));
        if (parsedT1.length > 0) tier1 = parsedT1;
      }
      if (Array.isArray(override.tier2)) {
        const parsedT2 = override.tier2
          .map((item) => parseModelDescriptor(item, 'tier2'))
          .filter((x): x is ModelCandidateSpec => Boolean(x));
        if (parsedT2.length > 0) tier2 = parsedT2;
      }
      if (
        typeof override.tier1DailyLimit === 'number' &&
        Number.isFinite(override.tier1DailyLimit) &&
        override.tier1DailyLimit >= 0
      ) {
        tier1DailyLimit = Math.floor(override.tier1DailyLimit);
      }
    } catch {
      console.warn(JSON.stringify({ event: 'ai_routing_json_invalid' }));
    }
  }

  return { tier1, tier2, tier1DailyLimit };
}

export function isCandidateAvailable(env: Partial<AppBindings> | undefined, spec: ModelCandidateSpec): boolean {
  if (!env) return false;
  if (spec.provider === 'openai') return Boolean(env.OPENAI_API_KEY);
  if (spec.provider === 'workers-ai') return Boolean(env.AI);
  return false;
}
