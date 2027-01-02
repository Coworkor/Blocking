# Creative-to-Packager Handoff Contract

The Creative Track (`blocking-editorial-creation` + `blocking-cartoon-generation`) delivers pure analytical prose, verified facts, and audited visuals to the **Site Packager** (`blocking-site-publishing`). Writers never write Astro imports, `<Term>` JSX, `catalog.ts`, CSS, or D1 SQL.

## 1. Cross-Surface Truth Invariants (Coordinator Working Context)

Maintained in session context/scratch from Phase 0 through Phase 3 to guarantee **cross-surface polarity & scope-boundary invariance** across concurrent writers (NOT parsed by `editorial:verify`):
- `canonicalFacts[]`: `{ topic, claim, denominator, asOfUtc, verifiedUrls[] }` — reconciled Tier 1 `T-0` baseline shared by sibling artifacts.
- `scopeBoundaries[]`: Explicit statutory, chain, or modality exclusions (preventing category drift across companion pieces).
- `thesisPolarity`: Unified analytical stance across Report / Brief / Roast so parallel formats never invert each other's claim.
- `approvedGlossaryIds[]`: Collision-free new term IDs cleared for `[[term-id|surface]]` emission.
- `viralFormatSlots`: `{ "<roast-slug>": "<Propagation Archetype + Compositional Topology>" }` — pre-allocated to prevent repetitive split-screens or duplicate meme formats across parallel Visual Directors.

Permanent retired-KPI and stale-count guards live in `scripts/editorial/lib/config.mjs` (`BANNED_UI_PATTERNS` / `STALE_COUNT_PATTERNS`), enforced mechanically on every `editorial:verify`.

Run `pnpm run editorial:inventory -- --check "<topic>"` during Phase 0.5 scouting and Phase 1 outlining to supply verified internal cross-link targets and series-continuity anchors (next Learn `stepOrder`, related Reports/Signals/Briefs, and orphan glossary terms) alongside `canonicalFacts` and `approvedGlossaryIds`.

## 2. Creative Track Outputs

1. **Approved Manuscripts** (passed directly to disjoint Site Packagers; scratch drafts never committed under `src/data/releases/`):
   - **Reports / Learn**: Clean Markdown prose, tables, runnable code fences, explicit `**Sources & As-Of (YYYY-MM-DD UTC):**` with verified `https://` links, and inline glossary markers `[[term-id|surface phrase]]`.
   - **Plain-JSX vs. Markdown Field Awareness**:
     - *Markdown-rendered*: Report MDX body, Learn MDX body, Research Brief `summaryMd`.
     - *Plain-JSX-rendered (NO raw backticks or `**bold**`)*: Roast `roastBody`, Roast `caption`, Brief `keyRisks[]`, Brief `telemetry.sources[]`.
   - **Editorial Caption**: `<= 140` chars (`editorial:verify` warns above 140). Must complement—not repeat verbatim—the text already rendered inside the cartoon image.

2. **Visual Director Deliverables** (`blocking-cartoon-generation`):
   - Canonical 5-field JSON prompt embedded directly in `src/content/roasts/<slug>.json` (`cartoonPrompt`: `task_name`, `intent_and_usage`, `visual_concept`, `core_elements`, `other_requirements`).
   - Verified raw artifact image path (inspected via `read_file` for comedic punch and exact verbatim spelling).

## 3. Site Packager Ownership (Automated via `scripts/editorial/`)

- Transform `[[term-id|surface]]` -> `<Term id="term-id">surface</Term>` (MDX, importing `../../components/editorial/Term.astro`) or `[surface](/glossary/#term-id)` (Brief `summaryMd`).
- Keep Report Bento metrics concise (`label <= 30`, `value <= 10`) without altering underlying facts.
- Wrap MDX-hazardous prose tokens outside code fences (e.g., `` `<5%` ``, `` `{expr}` ``) and strip raw Markdown from plain-JSX fields.
- Run `editorial:media`, `editorial:catalog -- --write`, `editorial:sync -- --prune`, `pnpm run build`, and `editorial:verify:all`.
- On multi-section/sitewide upgrades, complete the **Whole-Site Shell Gate** (`src/pages/`, `src/components/`, `src/styles/app.css`, `src/server/api.ts`).
