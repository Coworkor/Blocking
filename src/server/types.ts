export interface AppBindings {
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
  authorUserId: string | null;
  createdAt: string;
}
