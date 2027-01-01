export interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface AppBindings {
  ASSETS?: Fetcher;
  DB: D1Database;
  MEDIA: R2Bucket;
  SESSION: KVNamespace;
  AI: Ai;
  AGENT_RATE_LIMITER?: RateLimiterBinding;
  SITE_URL: string;
  TURNSTILE_SITE_KEY: string;
  TELEGRAM_COMMUNITY_URL?: string;
  X_HANDLE?: string;
  AI_TIER1_MODELS?: string;
  AI_TIER2_MODELS?: string;
  AI_TIER1_DAILY_LIMIT?: string;
  AI_ROUTING_JSON?: string;
  TURNSTILE_SECRET_KEY?: string;
  ADMIN_ACCESS_TOKEN?: string;
  AUTH_SECRET?: string;
  OPENAI_API_KEY?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  RESEND_API_KEY?: string;
}

export interface AuthUser {
  id: string;
  email: string | null;
  xHandle: string | null;
  displayName: string | null;
  role: string;
}

export interface RoastSignalRecord {
  id: string;
  slug: string;
  title: string;
  kicker: string;
  roastBody: string;
  verdictStamp: string;
  xHeatScore: number;
  caption: string | null;
  cartoonPrompt: string;
  mediaR2Key: string | null;
  mediaType: string;
  sourceXUrls: string[];
  status: string;
  origin?: string;
  publishedAt: string;
}

export interface ResearchBriefRecord {
  id: string;
  slug: string;
  query: string;
  topicTag: string;
  verdictBadge: string;
  summaryMd: string;
  xSentimentScore: number;
  keyRisks: string[];
  telemetry: Record<string, unknown>;
  isPublic: boolean;
  isListed: boolean;
  authorUserId: string | null;
  createdAt: string;
}
