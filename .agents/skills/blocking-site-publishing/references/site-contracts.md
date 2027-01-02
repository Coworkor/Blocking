# BLOCKING Site Contracts & Technical Invariants

Reference sheet for `Site Packager` (`blocking-site-publishing`) and maintainers extending `scripts/editorial/`.

## 1. Content Collections (`src/content.config.ts`)

- **Reports** (`src/content/reports/<slug>.mdx`):
  - Required frontmatter: `title`, `subtitle`, `category`, `readingTime`, `publishedAt` (`YYYY-MM-DD`), `keyTakeaways` (`string[]`), `metrics` (`{ label, value, delta }[]` with `label <= 30`, `value <= 10`). Omit `slug:` from frontmatter.
  - Component import: `import Term from "../../components/editorial/Term.astro";`
- **Learn Hub** (`src/content/learn/<slug>.mdx`):
  - Required frontmatter: `title`, `track` (`'beginner' | 'builder' | 'skeptic'`), `stepOrder` (number), `summary`, `duration`. Optional `publishedAt`. Omit `slug:` from frontmatter.
  - Component import: `import Term from "../../components/editorial/Term.astro";`

## 2. MDX Prose Safety & Plain-JSX Field Contracts

- **MDX Prose Outside Code Fences** (enforced by `scripts/editorial/lib/markdown-checks.mjs`):
  - Wrap bare `<5%`, `<$0.10`, `<100KB`, or `{expr}` in backticks so Astro's MDX parser never interprets them as JSX tags/expressions.
  - Fenced code blocks (` ``` `) are automatically stripped before `[[...]]` marker verification, so Bash `if [[ ... ]]` syntax inside code fences is safe.
- **Plain-JSX Fields** (`roastBody`, `caption`, `keyRisks[]`, `telemetry.sources[]`):
  - Rendered directly as JSX text (`<p>{roast.roastBody}</p>`, `<li>{risk}</li>`), NOT through `renderSafeMarkdownHtml()`. Must contain zero raw inline backticks, `**bold**`, `*italic*`, or `[label](url)` markdown links (enforced by `verifiers/editorial-content.mjs`).
- **Brief `summaryMd`**:
  - Rendered by `src/lib/markdown.ts` (`renderSafeMarkdownHtml`): supports `##`, `###`, lists, Markdown tables, links `[label](/glossary/#id)`, inline code, bold/italic. Never use `<Term>` JSX inside `summaryMd`.

## 3. Site Shell & API Invariants (`verifiers/site-shell.mjs`, `verifiers/api-mcp.mjs`)

- **Dynamic Counters**: Never hardcode total Report, Learn, or Glossary counts in `.astro` templates or `llms.txt.ts`—derive from `REPORT_CATALOG.length`, `LEARN_CATALOG.length`, and `GLOSSARY_TERMS.length`.
- **Prose Code Styling**: `src/styles/app.css` must define `.editorial-prose pre` so Learn/Report code blocks render cleanly with horizontal scroll.
- **Dual-Protocol MCP (`/api/mcp` in `src/server/api.ts`)**:
  - Advertises `protocol: '2026-07-28'` and `supportedProtocols: ['2026-07-28', '2025-03-26']`.
  - Enforces strict `Mcp-Method` / `Mcp-Name` / `MCP-Protocol-Version` / `_meta['io.modelcontextprotocol/protocolVersion']` parity and returns HTTP `400` JSON-RPC `-32020 HeaderMismatch` on mismatch, missing `Mcp-Method`/`Mcp-Name`/`_meta` version, or unexpected `Mcp-Name` on non-named methods when `MCP-Protocol-Version: 2026-07-28` is supplied.
  - Preserves backward-compatible `initialize` and bare JSON-RPC `tools/list` / `tools/call` for legacy `2025-03-26` / `2024-11-05` clients.
  - Note: `pnpm exec hono batch` runs offline without `cloudflare.config.ts` bindings (`c.env` is empty); verify D1/R2-backed live state via `cf d1 raw` / `cf r2 objects list` during deployment.

## 4. D1 & R2 Sync, Incremental Media, Rollback & Live Probes (`sync.mjs`, `release.mjs`, `rollback.mjs`)

- **Idempotent Schema-Diff Migration & D1 `raw --batch`**: Coerce SQL params to strings paired with `CAST(? AS INTEGER)`. `lib/d1-migrate.mjs` applies `src/server/db/schema.sql`, inspects live `PRAGMA table_info`, and executes idempotent `ALTER TABLE ADD COLUMN` diffs (refusing destructive `NOT NULL` without `DEFAULT` or `PRIMARY KEY` additions).
- **Two-Phase Additive-Deploy-Prune Cutover & Content-Addressed R2 Delta Sync**: `editorial:release --deploy` enforces clean-tree immutability, captures rollback anchors (active Worker Version ID + D1 Time Travel bookmark), runs **additive** remote D1/R2 sync, deploys the Worker (`cf deploy`), and runs `--prune-only` strictly **after** cutover succeeds (`--skip-prune` disables). R2 uploads compare local MD5 against object ETag to skip unchanged blobs (`--force-upload` overrides).
- **Post-Deploy Storage-Parity & Live HTTP/MIME Smoke Probes**: `lib/release-checks.mjs` verifies D1 row counts, paginated R2 `cartoons/*` keys (zero missing/orphaned blobs), AND live HTTP responses on `https://blocking.net` (`/api/health` JSON, `/llms.txt` counts, `/sitemap.xml`, `/about/` Methodology Handbook `#scoring-verdicts` anchor, new Report/Learn HTML + `.md` mirrors, newest Roast/Brief pages, and `/api/media/*` raster MIME check rejecting SVG fallbacks).
- **Rollback Anchors & Safe Dry-Run CLI**: Root `RELEASES.md` stores `Previous Worker Version ID` and `Pre-Deploy D1 Bookmark` per release tag. `editorial:rollback` defaults to zero-arg dry-run preview from the latest entry; pass `--force` to shift Worker traffic back and `--restore-d1 --force` to run D1 Time Travel restore.
- **Idempotent Upserts**: Both `roast_signals` and `research_briefs` upsert on `ON CONFLICT(slug) DO UPDATE SET ...`. `roastSignals[].caption` is embedded inside `cartoon_prompt` JSON and backed up in `src/lib/roast-caption.ts` (`<= 140` chars).
- **Resilient Retries & Safe Pruning**: `lib/cf-exec.mjs` retries transient errors (`fetch failed`, `429`, `EPIPE`, `UND_ERR_*`, `502–504`) up to 3 times with exponential backoff. Passing `--prune` (or `--prune-only`) removes retired D1 slugs (scoped to `roast_signals` and `author_user_id = 'max-block'` briefs) and paginates `cartoons/*` via `--start-after` to delete orphaned R2 objects. `--dry-run` performs zero disk/SQL writes; empty bundles and `>50%` deletions are blocked unless `--allow-empty-prune` / `--force-prune` are explicitly passed.
- **Media Route Fallback**: `/api/media/*` reads R2 `MEDIA` first, falls back to static `ASSETS` (`/images/${key}`), and renders inline SVG only if neither exists.
