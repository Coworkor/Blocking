# Creative-to-Packager Handoff Contract

The Creative Track (`blocking-editorial-creation` + `blocking-cartoon-generation`) delivers pure analytical prose, verified facts, and audited visuals to the **Site Packager** (`blocking-site-publishing`). Writers never write Astro imports, `<Term>` JSX, `catalog.ts`, CSS, or D1 SQL.

## 1. Shared Release Truth (`src/data/releases/<YYYY-MM-DD>/fact-ledger.json`)

Maintained by the Coordinator from Phase 0 through Phase 3 so parallel authors never contradict each other on shared metrics, protocol timelines, or official domains:
- `canonicalFacts[]`: `{ topic, claim, denominator, verifiedUrls[] }` — single source of truth whenever two deliverables cite the same dataset or event.
- `approvedGlossaryIds[]`: New term IDs approved for this release so every author can safely emit `[[term-id|surface]]`.
- `bannedLegacyTokens[]`: Retired synthetic KPIs, stale branding strings, or unverified citations enforced automatically by `editorial:verify`.
- `visualStyleSlots`: `{ "<roast-slug>": "<Assigned Visual Medium & Color Mood>" }` — pre-locked by Coordinator before spawning parallel Visual Directors.

Run `pnpm run editorial:inventory -- --check "<topic>"` during Phase 0.5 scouting and Phase 1 outlining to supply verified internal cross-link targets and series-continuity anchors (next Learn `stepOrder`, related Reports/Signals/Briefs, and orphan glossary terms) alongside `canonicalFacts` and `approvedGlossaryIds`.

## 2. Creative Track Outputs

1. **Approved Manuscripts** (`src/data/releases/<YYYY-MM-DD>/manuscripts/<name>.md`):
   - **Reports / Learn**: Clean Markdown prose, tables, runnable code fences, explicit `**Sources & As-Of (YYYY-MM-DD UTC):**` with verified `https://` links, and inline glossary markers `[[term-id|surface phrase]]`.
   - **Plain-JSX vs. Markdown Field Awareness**:
     - *Markdown-rendered*: Report MDX body, Learn MDX body, Research Brief `summaryMd`.
     - *Plain-JSX-rendered (NO raw backticks or `**bold**`)*: Roast `roastBody`, Roast `caption`, Brief `keyRisks[]`, Brief `telemetry.sources[]`.
   - **Editorial Caption**: `<= 140` chars (`editorial:verify` warns above 140). Must complement—not repeat verbatim—the text already rendered inside the cartoon image.

2. **Visual Director Deliverables** (`blocking-cartoon-generation`):
   - Canonical 5-field JSON prompt saved at `src/data/releases/<YYYY-MM-DD>/prompts/<slug>.json` (`task_name`, `intent_and_usage`, `visual_concept`, `core_elements`, `other_requirements`).
   - Verified raw artifact image path (inspected via `read_file` for comedic punch and exact verbatim spelling).

## 3. Site Packager Ownership (Automated via `scripts/editorial/`)

- Transform `[[term-id|surface]]` -> `<Term id="term-id">surface</Term>` (MDX, importing `../../components/editorial/Term.astro`) or `[surface](/glossary/#term-id)` (Brief `summaryMd`).
- Keep Report Bento metrics concise (`label <= 30`, `value <= 10`) without altering underlying facts.
- Wrap MDX-hazardous prose tokens outside code fences (e.g., `` `<5%` ``, `` `{expr}` ``) and strip raw Markdown from plain-JSX fields.
- Run `editorial:media`, `editorial:assemble --merge-glossary`, `editorial:catalog --write`, `editorial:sync --prune`, `pnpm run build`, and `editorial:verify:all`.
- On multi-section/sitewide upgrades, complete the **Whole-Site Shell Gate** (`src/pages/`, `src/components/`, `src/styles/app.css`, `src/server/api.ts`).
