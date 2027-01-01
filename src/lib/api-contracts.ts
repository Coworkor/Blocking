export type ApiErrorCode =
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'USER_LIMIT'
  | 'RESEARCH_LIMIT'
  | 'TURNSTILE_REQUIRED'
  | 'EMAIL_AUTH_UNAVAILABLE'
  | 'OTP_INVALID_OR_EXPIRED'
  | 'OTP_COOLDOWN'
  | 'OTP_RATE_LIMITED'
  | 'DOMAIN_IRRELEVANT'
  | 'PRECHECK_UNAVAILABLE'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UNAUTHORIZED'
  | 'INVALID_INPUT'
  | 'GONE'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

export interface ApiErrorEnvelope {
  ok: false;
  code: ApiErrorCode | string;
  error: string;
  retryAfter?: number;
  refunded?: boolean;
  remaining?: number;
  hint?: string;
}

export interface AuthUserDto {
  id: string;
  email: string | null;
  xHandle: string | null;
  displayName: string | null;
  role: string;
}

export interface AuthQuotasDto {
  companionUsed: number;
  companionLimit: number;
  companionRemaining: number;
  researchUsed: number;
  researchLimit: number;
  researchRemaining: number;
}

export interface AuthMeDto {
  ok: boolean;
  authenticated: boolean;
  user: AuthUserDto | null;
  quotas: AuthQuotasDto;
  turnstileSiteKey?: string;
  emailAuthReady?: boolean;
  xOAuthEnabled?: boolean;
  guestPassActive?: boolean;
}

export interface PublicBriefTelemetry {
  provider?: string;
  tier?: string;
  fetchedAt?: string;
  sources?: string[];
  webCitations?: Array<{ title?: string; url?: string }>;
  matchedAssets?: Array<{
    name?: string;
    symbol?: string;
    priceUsd?: number | null;
    marketCapUsd?: number | null;
    fdvUsd?: number | null;
    circulatingPct?: number | null;
  }>;
  matchedAsset?: {
    name?: string;
    symbol?: string;
    priceUsd?: number | null;
    marketCapUsd?: number | null;
    fdvUsd?: number | null;
    circulatingPct?: number | null;
  };
  matchedProtocols?: Array<{
    name?: string;
    tvlUsd?: number;
    category?: string | null;
  }>;
  matchedChain?: string;
  matchedChainTvlUsd?: number;
  seeded?: boolean;
}

export interface PublicBriefDto {
  id: string;
  slug: string;
  query: string;
  topicTag: string;
  verdictBadge: string;
  summaryMd: string;
  xSentimentScore: number;
  keyRisks: string[];
  telemetry: PublicBriefTelemetry;
  isPublic: boolean;
  isListed: boolean;
  provenance: 'editorial' | 'featured' | 'unlisted';
  createdAt: string;
}

export interface CompanionSseChunk {
  token?: string;
  done?: boolean;
  provider?: string;
  tier?: 'tier1' | 'tier2' | 'preview';
  model?: string;
  webSearchUsed?: boolean;
  remaining?: number;
  followUps?: string[];
  sources?: Array<{ title: string; url: string }>;
  interrupted?: boolean;
  error?: string;
  code?: string;
}

export type ResearchSseStage =
  | 'cache_check'
  | 'reserved'
  | 'precheck'
  | 'telemetry'
  | 'synthesis'
  | 'persisting'
  | 'done'
  | 'error';

export interface ResearchSseEvent {
  stage: ResearchSseStage;
  message?: string;
  brief?: PublicBriefDto;
  cached?: boolean;
  remaining?: number;
  refunded?: boolean;
  error?: string;
  code?: string;
  hint?: string;
}

export interface AdminStatsDto {
  ok: boolean;
  counts: {
    roasts: number;
    publishedRoasts: number;
    draftRoasts: number;
    briefs: number;
    unlistedBriefs: number;
    hiddenBriefs: number;
    subscribers: number;
    users: number;
  };
  pagination: {
    roastsLimit: number;
    roastsOffset: number;
    briefsLimit: number;
    briefsOffset: number;
  };
  providers: {
    openai?: boolean;
    workersAi?: boolean;
    routing?: {
      tier1Configured: string[];
      tier2Configured: string[];
      tier1Active: string[];
      tier2Active: string[];
    };
    tier1CircuitBreaker?: {
      used: number;
      limit: number;
      remaining: number;
      tripped: boolean;
      degraded?: boolean;
      unit?: string;
    };
  };
  roasts: Array<{
    slug: string;
    title: string;
    status: string;
    origin?: string;
    verdictStamp: string;
    mediaR2Key: string | null;
    publishedAt: string;
  }>;
  briefs: Array<{
    slug: string;
    query: string;
    topicTag: string;
    verdictBadge: string;
    isPublic: boolean;
    isListed: boolean;
    authorUserId: string | null;
    createdAt: string;
  }>;
}
