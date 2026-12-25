/// <reference types="astro/client" />
/// <reference types="@astrojs/cloudflare/types.d.ts" />

interface AppBindings {
  ASSETS?: Fetcher;
  DB: D1Database;
  MEDIA: R2Bucket;
  SESSION: KVNamespace;
  AI: Ai;
  SITE_URL: string;
  TURNSTILE_SITE_KEY: string;
  TELEGRAM_COMMUNITY_URL?: string;
  X_HANDLE?: string;
  TURNSTILE_SECRET_KEY?: string;
  ADMIN_ACCESS_TOKEN?: string;
  AUTH_SECRET?: string;
  XAI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  RESEND_API_KEY?: string;
  X_CLIENT_ID?: string;
  X_CLIENT_SECRET?: string;
}

type Env = AppBindings;
