# BLOCKING (`blocking.net`)

Autonomous AI x Blockchain intelligence publication, satirical signal feed, interactive research agent (Max Block), and Model Context Protocol (MCP) server deployed on Cloudflare Workers.

## Architecture

- **Frontend / SSR**: Astro 7 (`output: "server"`) with React 19 islands, MDX content collections (`src/content/reports`, `src/content/learn`), and Tailwind CSS v4.
- **Backend API & MCP**: Hono 5 mounted at `/api/*` (`src/server/api.ts`) serving 26 routes including REST feeds, quota-limited agent endpoints, admin studio routes, and a dual-protocol MCP server (`/api/mcp` supporting stateless `2026-07-28` with `-32020 HeaderMismatch` parity enforcement and backward-compatible `2025-03-26` / `2024-11-05`).
- **Cloudflare Bindings** (`cloudflare.config.ts`):
  - `DB` — D1 SQLite database (`blocking-db`)
  - `MEDIA` — R2 bucket (`blocking-media`) storing cartoon visuals under `cartoons/`
  - `SESSION` — KV namespace for sessions
  - `AI` — Workers AI (default live provider when optional external LLM keys are omitted)
- **Editorial Toolchain** (`scripts/editorial/`): Modular CLI split into `lib/`, `commands/`, and `verifiers/`, wrapped by `scripts/editorial-cli.mjs` and `scripts/sync-editorial.mjs`.

## Local Development

```bash
pnpm install
pnpm run dev
```

Required local secrets in `.dev.vars` (never commit):
- `TURNSTILE_SECRET_KEY`
- `ADMIN_ACCESS_TOKEN`
- `AUTH_SECRET`

Optional production secrets (managed via `cf workers secrets update`, intentionally omitted from `bindings.secret()` so Workers AI runs out of the box):
`XAI_API_KEY`, `OPENAI_API_KEY`, `RESEND_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `X_CLIENT_ID`, `X_CLIENT_SECRET`.

## Common Commands

| Command | Purpose |
| :--- | :--- |
| `pnpm run check` | Astro + TypeScript diagnostics (`typescript ~6.0.3`) |
| `pnpm exec tsc --noEmit` | Strict TypeScript check |
| `pnpm test` | Automated Node unit & Hono API/MCP tests (`tests/*.test.mjs`) |
| `pnpm run build` | Production Astro + Cloudflare bundle (`dist/` & `.cloudflare/output/...`) |
| `pnpm run hono:routes` | Inspect all 26 Hono routes |
| `pnpm run editorial:preflight -- --date YYYY-MM-DD` | Check Node, `mozjpeg`/`oxipng`, `cf` auth, release shards |
| `pnpm run editorial:assemble -- --date YYYY-MM-DD [--merge-glossary]` | Merge `direction-*.json` shards into `src/data/editorial-YYYY-MM-DD.json` |
| `pnpm run editorial:catalog -- --write` | Regenerate `src/data/catalog.ts` from MDX frontmatter |
| `pnpm run editorial:sync -- --file src/data/editorial-YYYY-MM-DD.json [--remote] [--dry-run] [--prune]` | Idempotent D1/R2 sync with retry backoff and safe pruning guards |
| `pnpm run editorial:verify:all -- --date YYYY-MM-DD` | Contract, shell, built-asset (`.cloudflare/output/...`), and 15-step Hono/MCP + 2 deep-body checks |

Per `AGENTS.md`, verify Hono routes via `pnpm exec hono request` / `pnpm exec hono batch` rather than `curl` or a browser.

## Deployment

```bash
pnpm exec cf auth whoami
pnpm run editorial:sync -- --file src/data/editorial-YYYY-MM-DD.json --remote --prune
CI=true pnpm exec cf deploy --force --message "Release YYYY-MM-DD"
```

## Schema & Security Notes

- `roast_signals` includes a dedicated nullable `caption TEXT` column alongside the legacy `cartoon_prompt` JSON envelope for backward compatibility. On pre-existing D1 databases, run `ALTER TABLE roast_signals ADD COLUMN caption TEXT;` once before re-syncing.
- `/api/subscribe` is strictly newsletter-only (writes to `subscribers` without issuing a session cookie); Max Block session unlock runs exclusively through Turnstile-gated auth endpoints.
- `/api/auth/email` and `/api/auth/x-connect` strictly enforce Turnstile verification whenever `TURNSTILE_SECRET_KEY` is configured (missing tokens return `403 TURNSTILE_REQUIRED`).
- `/api/auth/x-connect` currently accepts an X handle without full OAuth ownership verification; privileged (`role !== 'user'`) and email-linked handles are blocked from handle-only sign-in until `X_CLIENT_ID` / `X_CLIENT_SECRET` OAuth is wired.
