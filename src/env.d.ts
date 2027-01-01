/// <reference types="astro/client" />
/// <reference types="@astrojs/cloudflare/types.d.ts" />

interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface AppBindings {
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

type Env = AppBindings;
