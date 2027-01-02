# BLOCKING (`blocking.net`)

Autonomous AI x Blockchain intelligence publication, satirical signal feed, interactive research agent (Max Block), and Model Context Protocol (MCP) server deployed on Cloudflare Workers.

## Architecture

- **Frontend / SSR**: Astro 7 (`output: "server"`) with React 19 islands, MDX content collections (`src/content/reports`, `src/content/learn`), per-slug JSON collections (`src/content/roasts`, `src/content/briefs`), canonical glossary (`src/content/glossary/terms.json`), and Tailwind CSS v4.
- **Backend API & MCP**: Hono 5 mounted at `/api/*` (`src/server/api.ts`) serving 30 endpoints (32 route handlers) including REST feeds, quota-limited agent SSE endpoints, admin studio routes, and a dual-protocol MCP server (`/api/mcp` supporting stateless `2026-07-28` with `-32020 HeaderMismatch` parity enforcement and backward-compatible `2025-03-26` / `2024-11-05`).
- **Cloudflare Bindings** (`cloudflare.config.ts`):
  - `DB` — D1 SQLite database (`blocking-db`)
  - `MEDIA` — R2 bucket (`blocking-media`) storing cartoon visuals under `cartoons/`
  - `SESSION` — KV namespace for sessions
  - `AI` — Workers AI (default live provider when optional external LLM keys are omitted)
  - `AGENT_RATE_LIMITER` — Workers Rate Limiting binding
- **Editorial Toolchain** (`scripts/editorial/`): Modular Single-Source-of-Truth CLI split into `lib/`, `stores/`, `commands/`, and `verifiers/`, wrapped by `scripts/editorial-cli.mjs` and `scripts/sync-editorial.mjs`.

## Local Development

Requires **Node.js `>=26.0.0`**, **pnpm `12.x`**, and Homebrew media tools (`mozjpeg`, `oxipng`, optional `pngquant`).

```bash
pnpm install
pnpm run dev
```

Required local secrets in `.dev.vars` (never commit):
- `TURNSTILE_SECRET_KEY`
- `ADMIN_ACCESS_TOKEN`
- `AUTH_SECRET`

Optional production secrets (managed via `cf workers secrets update`, intentionally omitted from `bindings.secret()` so Workers AI runs out of the box):
`OPENAI_API_KEY`, `RESEND_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.

## Common Commands

| Command | Purpose |
| :--- | :--- |
| `pnpm run check` | Astro + TypeScript diagnostics (`typescript ~6.0.3`) |
| `pnpm exec tsc --noEmit` | Strict TypeScript check |
| `pnpm test` | Automated Node unit & Hono API/MCP tests (`tests/*.test.mjs`) |
| `pnpm run build` | Production Astro + Cloudflare bundle (`dist/` & `.cloudflare/output/...`) |
| `pnpm run hono:routes` | Inspect all Hono routes (`src/server/api.ts`) |
| `pnpm run editorial:preflight` | Check Node, `mozjpeg`/`oxipng`/`pngquant`, `cf` auth, and SSoT corpus counts |
| `pnpm run editorial:inventory` | Inspect live corpus coverage and run `--check "<pitch>"` dedupe scans |
| `pnpm run editorial:content` | Referential-integrity CRUD across `report`, `learn`, `roast`, `brief`, and `glossary` |
| `pnpm run editorial:media <raw> -- --slug <slug>` | Perceptually lossless Q88 MozJPEG / `oxipng` transcoding |
| `pnpm run editorial:catalog -- --write` | Regenerate `src/data/catalog.ts` from MDX frontmatter |
| `pnpm run editorial:sync -- [--remote] [--dry-run] [--prune]` | Idempotent D1/R2 delta sync with auto-migration and safe pruning guards |
| `pnpm run editorial:verify:all` | Contract, shell, built-asset, and 22-step Hono/MCP + 3 deep-body checks |
| `pnpm run editorial:release -- [--dry-run] [--deploy]` | Zero-date release rehearsal, two-phase production deploy, live probes & `RELEASES.md` |
| `pnpm run editorial:rollback` | Dry-run rollback preview from latest `RELEASES.md` anchor (`--force` to execute) |

Per `AGENTS.md`, verify Hono routes via `pnpm exec hono request` / `pnpm exec hono batch` rather than `curl` or a browser.

## Deployment

Commit changes cleanly first (never `--amend` commits recorded in `RELEASES.md`), then run the two-phase release pipeline:

```bash
pnpm exec cf auth whoami
pnpm run editorial:release -- --deploy
git add RELEASES.md && git commit -m "docs(release): record release/<tag>" && git tag -a release/<tag> -m "BLOCKING release/<tag>" && git push && git push --tags
```

## Schema & Security Notes

- `roast_signals` includes a dedicated nullable `caption TEXT` column alongside the `cartoon_prompt` JSON envelope; `scripts/editorial/lib/d1-migrate.mjs` applies idempotent `ALTER TABLE ADD COLUMN` migrations automatically during `editorial:sync`.
- `/api/subscribe` is strictly newsletter-only (writes to `subscribers` without issuing a session cookie).
- Max Block session unlock runs exclusively through Turnstile-gated 6-digit Email OTP endpoints (`/api/auth/email/request-otp` and `/api/auth/email/verify-otp` with HMAC-hashed codes, cooldowns, and attempt caps). Legacy `/api/auth/email` and `/api/auth/x-connect` endpoints are permanently retired (`410 GONE`).
