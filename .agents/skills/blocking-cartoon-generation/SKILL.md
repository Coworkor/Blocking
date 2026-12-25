---
name: blocking-cartoon-generation
description: >-
  Use when designing high-virality social-media satirical visuals, invoking a dedicated Creative Visual Director subagent with pre-allocated non-monotonous art styles, few-shot satirical ideation meta-prompts, canonical 5-field JSON prompts with native Nano Banana 3 typography, strictly serial generation, and visual QA.
---

# BLOCKING Viral Social-Media Visual Satire (Multi-Style)

We design **scroll-stopping, share-worthy satirical visuals for X, Telegram, and social feeds**—never one monotonous monochrome house style. Modern generators (**Nano Banana 3** et al.) excel across photorealism, 3D clay/vinyl dioramas, retro ad print, pop-art comics, constructivist posters, and broken software UI parodies—while rendering crisp native dialogue balloons, stickers, signs, and UI dialogs directly inside the frame.

## Decoupled Three-Step Pipeline

### Step 1: Pre-Lock Style Slots & Ideate via Few-Shot Director Meta-Prompt

1. **Coordinator Style-Slot Pre-Allocation (Zero Collision)**: Before invoking parallel `Creative Visual Director` subagents for a multi-piece batch, assign each Roast a **distinct medium + color mood** inside `fact-ledger.json -> visualStyleSlots` so parallel directors never accidentally converge on the same style or palette.
2. **Dedicated Creative Visual Director Subagent**: Give the director ONLY the Roast headline, core contradiction, 2–3 verified receipts, its assigned style slot, and [Few-Shot Creative Strategies](./references/creative-strategies.md).
3. **Require 3 Candidate Gags -> Pick the 1.5-Second Winner**: Each concept must use `<= 3` foreground actors/props, pass the mobile `350px` thumb-stop test, and fuse visual absurdity with surgical in-image text (`1` crisp headline/speech bubble `<= 14 words` + `1–2` `1–3 word` prop/UI tags).

### Step 2: Compile Canonical 5-Field JSON Prompt + Complementary Web Caption

Save the winning concept to `src/data/releases/<YYYY-MM-DD>/prompts/<slug>.json` (scaffoldable via `pnpm run editorial:scaffold -- --kind cartoon-prompt --date YYYY-MM-DD --slug <slug>`) following [JSON Prompt Schema](./references/json-prompt-schema.md):
- `task_name`
- `intent_and_usage`
- `visual_concept`
- `core_elements` (with exact double-quoted verbatim strings)
- `other_requirements` (`style`, `composition`, `typography_and_lettering`, `text_accuracy`)

**Complementary Caption Rule (`roastSignals[].caption`, `<= 140` chars, plain text)**:
- *In-image text* delivers the immediate 1.5-second emotional/comedic snap.
- *Web `<figcaption>`* delivers the dry empirical punchline beneath the frame. Never echo the in-image text word-for-word.

### Step 3: Strictly Serial Generation, Visual QA & Handoff

1. **Serialize `image-generator` Calls (`Concurrency = 1`)**: Dispatch **1** `image-generator` call at a time (wait for completion before launching the next). Parallel image generation frequently triggers `HTTP 503` capacity errors.
2. **Mandatory Visual & Spelling QA (`read_file`)**: Open every generated `.jpg` directly via `read_file` and verify:
   - *Direction of irony*: Does the protagonist/punchline point the right way (e.g., the legacy trap is rejected, not the hero)?
   - *Mobile legibility & style freshness*: High figure-ground contrast, vivid assigned aesthetic, readable at phone width.
   - *Exact typography*: Every double-quoted string matches verbatim with zero misspelled characters or stray gibberish. Regenerate or apply a targeted edit if any word or gag direction misses.
3. **Hand Off to Site Packager**: Deliver verified artifact path + `prompts/<slug>.json` + `roastSignals[].caption` for lossless compression via `pnpm run editorial:media`.
