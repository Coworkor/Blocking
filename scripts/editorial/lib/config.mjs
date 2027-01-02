import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '../../..');
export const REPORTS_DIR = path.join(ROOT, 'src/content/reports');
export const LEARN_DIR = path.join(ROOT, 'src/content/learn');
export const ROASTS_DIR = path.join(ROOT, 'src/content/roasts');
export const BRIEFS_DIR = path.join(ROOT, 'src/content/briefs');
export const GLOSSARY_PATH = path.join(ROOT, 'src/content/glossary/terms.json');
export const CATALOG_PATH = path.join(ROOT, 'src/data/catalog.ts');
export const RELEASE_LEDGER_PATH = path.join(ROOT, 'RELEASES.md');
export const CARTOONS_DIR = path.join(ROOT, 'public/images/cartoons');
export const SCHEMA_SQL_PATH = path.join(ROOT, 'src/server/db/schema.sql');
export const APP_CSS_PATH = path.join(ROOT, 'src/styles/app.css');
export const BUILT_ASSETS_DIR = path.join(ROOT, '.cloudflare/output/v1/workers/default/assets');

export const D1_ID = 'fa55f3fc-7541-4b55-8ac2-181141886f28';
export const R2_BUCKET = 'blocking-media';
export const WORKER_NAME = 'blocking-net';
export const SITE_ORIGIN = 'https://blocking.net';

export const TRACK_ORDER = { beginner: 0, builder: 1, skeptic: 2 };

export const BRIEF_VERDICTS = new Set([
  'MIXED EXECUTION',
  'STRUCTURAL RISK',
  'HIGH HYPE / LOW PROOF',
  'SHIPPING',
  'SUBSTANTIVE BUILD',
  'PROCEED WITH GUARDRAILS',
]);

export const ROAST_STAMPS = new Set([
  'CERTIFIED VAPOR',
  'INFRASTRUCTURE COPE',
  'HIGH HYPE / LOW PROOF',
  'EXIT LIQUIDITY',
  'PURE TOKENOMICS THEATER',
  'SHIPPING CODE',
]);

export const CARTOON_PROMPT_KEYS = [
  'task_name',
  'intent_and_usage',
  'visual_concept',
  'core_elements',
  'other_requirements',
];

export const PROMPT_OTHER_REQ_KEYS = [
  'style',
  'composition',
  'typography_and_lettering',
  'text_accuracy',
];

export const LIMITS = {
  METRIC_LABEL_MAX: 30,
  METRIC_VALUE_MAX: 10,
  CAPTION_WARN_MAX: 140,
  MIN_IMAGE_WIDTH: 800,
  TARGET_ASPECT_RATIO: 16 / 9,
  ASPECT_TOLERANCE: 0.2,
};

/**
 * Legacy placeholder numbers/labels retired in the 2026-12-22 overhaul that
 * must never silently creep back into UI pages, components, or API files.
 */
export const BANNED_UI_PATTERNS = [
  { label: "stale '-v2.jpg' fallback", regex: /-v2\.jpg/ },
  { label: "stale 'ENGRAVED PLATES' copy", regex: /\bENGRAVED PLATES\b/ },
  { label: "stale 'PRINT PLATE' copy", regex: /\bPRINT PLATE\b/ },
  { label: "synthetic '99.2%' KPI", regex: /\b99\.2%/ },
  { label: "synthetic '~14,000x' KPI", regex: /~14,000x/ },
  { label: "synthetic '6.8%' TEE KPI", regex: /\b6\.8%/ },
  { label: "stale '$0.0014' KPI", regex: /\$0\.0014\b/ },
];

export const STALE_COUNT_PATTERNS = [
  { label: "stale '36 Terms' count", regex: /\b36\s+Terms?\b/i },
  { label: "stale '58 Terms' count", regex: /\b58\s+Terms?\b/i },
  { label: "stale '9-lesson / 9 Guides' count", regex: /\b9-lesson\b|\b9 Guides\b/i },
  { label: "stale '6 Monographs' count", regex: /\b6 Monographs\b/i },
];
