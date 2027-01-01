CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  x_handle TEXT UNIQUE,
  display_name TEXT,
  avatar_url TEXT,
  newsletter_opt_in INTEGER NOT NULL DEFAULT 1,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'user',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_otps (
  email_hash TEXT PRIMARY KEY,
  code_hmac TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  window_count INTEGER NOT NULL DEFAULT 1,
  window_started_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roast_signals (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  kicker TEXT NOT NULL,
  roast_body TEXT NOT NULL,
  verdict_stamp TEXT NOT NULL,
  x_heat_score INTEGER NOT NULL DEFAULT 85,
  caption TEXT,
  cartoon_prompt TEXT NOT NULL,
  media_r2_key TEXT,
  media_type TEXT NOT NULL DEFAULT 'image',
  source_x_urls TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'published',
  origin TEXT NOT NULL DEFAULT 'editorial',
  published_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS research_briefs (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  query TEXT NOT NULL,
  query_norm TEXT,
  topic_tag TEXT NOT NULL,
  verdict_badge TEXT NOT NULL,
  summary_md TEXT NOT NULL,
  x_sentiment_score INTEGER NOT NULL DEFAULT 50,
  key_risks_json TEXT NOT NULL DEFAULT '[]',
  telemetry_json TEXT NOT NULL DEFAULT '{}',
  is_public INTEGER NOT NULL DEFAULT 1,
  is_listed INTEGER NOT NULL DEFAULT 1,
  author_user_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_quotas (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  date_utc TEXT NOT NULL,
  companion_count INTEGER NOT NULL DEFAULT 0,
  research_count INTEGER NOT NULL DEFAULT 0,
  tier1_count INTEGER NOT NULL DEFAULT 0,
  refund_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscribers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'island',
  x_handle TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_roast_status_pub ON roast_signals(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_briefs_public_created ON research_briefs(is_public, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_briefs_listed_created ON research_briefs(is_public, is_listed, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_briefs_author_created ON research_briefs(author_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_briefs_query ON research_briefs(query);
CREATE INDEX IF NOT EXISTS idx_briefs_query_norm ON research_briefs(query_norm, is_public, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotas_ident ON usage_quotas(identifier, date_utc);
