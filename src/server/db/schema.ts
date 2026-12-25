import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').unique(),
  xHandle: text('x_handle').unique(),
  displayName: text('display_name'),
  avatarUrl: text('avatar_url'),
  newsletterOptIn: integer('newsletter_opt_in').notNull().default(1),
  role: text('role').notNull().default('user'),
  createdAt: text('created_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const roastSignals = sqliteTable('roast_signals', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  kicker: text('kicker').notNull(),
  roastBody: text('roast_body').notNull(),
  verdictStamp: text('verdict_stamp').notNull(),
  xHeatScore: integer('x_heat_score').notNull().default(85),
  caption: text('caption'),
  cartoonPrompt: text('cartoon_prompt').notNull(),
  mediaR2Key: text('media_r2_key'),
  mediaType: text('media_type').notNull().default('image'),
  sourceXUrls: text('source_x_urls').notNull().default('[]'),
  status: text('status').notNull().default('published'),
  publishedAt: text('published_at').notNull(),
});

export const researchBriefs = sqliteTable('research_briefs', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  query: text('query').notNull(),
  topicTag: text('topic_tag').notNull(),
  verdictBadge: text('verdict_badge').notNull(),
  summaryMd: text('summary_md').notNull(),
  xSentimentScore: integer('x_sentiment_score').notNull().default(50),
  keyRisksJson: text('key_risks_json').notNull().default('[]'),
  telemetryJson: text('telemetry_json').notNull().default('{}'),
  isPublic: integer('is_public').notNull().default(1),
  authorUserId: text('author_user_id'),
  createdAt: text('created_at').notNull(),
});

export const usageQuotas = sqliteTable('usage_quotas', {
  id: text('id').primaryKey(), // `${identifier}:${date_utc}`
  identifier: text('identifier').notNull(),
  dateUtc: text('date_utc').notNull(),
  companionCount: integer('companion_count').notNull().default(0),
  researchCount: integer('research_count').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

export const subscribers = sqliteTable('subscribers', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  source: text('source').notNull().default('island'),
  xHandle: text('x_handle'),
  createdAt: text('created_at').notNull(),
});
