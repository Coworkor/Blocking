---
name: blocking-cartoon-generation
description: >-
  Use when engineering high-propagation memetic visuals and satirical artifacts for X and Telegram: optimizing for zero-context shareability, social currency, non-monotonous transmission formats (found artifacts, X-ray cutaways, interface subversion, reply-dunk memes), canonical 5-field Nano Banana 3 JSON prompts, serial generation, and visual QA.
---

# BLOCKING Memetic Propagation & Visual Satire

**100x Propagation Bar (The Forwarding Impulse Test):** An image succeeds **only** if a tired builder, trader, or founder scrolling X at 2x speed stops, screenshots or saves it, and drops it into a Telegram group chat or Quote-Tweet **with zero link or caption required**. Art style is strictly downstream of propagation format—never slap a new paint texture onto the same tired left-vs-right comparison cartoon. **Explicitly ban defaulting to symmetrical split-screens and "Ben Garrison over-labeling" (three ALL-CAPS headline statistics pasted onto props).**

## Three First-Principles Propagation Laws

1. **Transmission Archetype Before Art Style (`viralFormatSlots`):** Pre-allocate disjoint **propagation formats & compositional topologies** across every batch—*Found-Artifact Double-Take*, *Structural Cutaway / X-Ray Exposure*, *Deadpan Interface / Document Subversion*, *Reusable Reply-Dunk Archetype*, and *Single-Frame Cinematic Irony*—varying camera geometry (overhead flat-lay, macro evidence shot, airport scanner, 2am first-person POV, clinical document). Select rendering medium purely to maximize verisimilitude and emotional sting for that artifact.
2. **Semiotic Economy & Deadpan Vernacular (`350px` Zero-Context Hit):** Every pixel must earn its space on a `350px` phone screen (`<= 3` dominant focal zones, generous negative space, zero micro-carriers like lapel pins or tiny badges). Replace robotic ALL-CAPS telemetry banners with **deadpan human vernacular**—authentic thermal-receipt lines, pharma side-effect warnings, OSHA stickers, OS crash prompts, or **0–1 razor-sharp lines** when staging carries the sting. Enforce *signifier-signified coherence* and *counter-PR foil tension*.
3. **Barthesian Visual-Verbal Relay & Prompt-Image Immutability:** Split meaning without echo: the in-frame artifact operates as **standalone viral ammunition**; the plain-text web **`<figcaption>` (`<= 140` chars)** supplies the dry empirical receipt with zero verbatim overlap. Dispatch `image-generator` **strictly serially (`Concurrency = 1`)** to prevent `HTTP 503`, audit at high resolution (`read_file`) against the Forwarding Impulse Test, `350px` legibility, and verbatim typography, lock the **exact final 5-field `cartoonPrompt`** matching the approved asset in `src/content/roasts/<slug>.json`, and transcode via `pnpm run editorial:media <raw> -- --slug <slug>`.

## Execution Pipeline

1. **Format Allocation & Ideation:** Coordinator assigns disjoint `viralFormatSlots` (transmission archetype + camera topology). Give a dedicated `Creative Visual Director` ONLY the Roast headline, core contradiction, 2–3 verified receipts, assigned slot, and [Few-Shot Propagation Strategies](./references/creative-strategies.md); pitch **3 structurally distinct artifact concepts** and ship only the one passing the Forwarding Impulse Test.
2. **Canonical 5-Field Prompt + Caption:** Compile `cartoonPrompt` (`task_name`, `intent_and_usage`, `visual_concept`, `core_elements`, `other_requirements`) per [JSON Prompt Schema](./references/json-prompt-schema.md), plus complementary `caption` synced to `src/lib/roast-caption.ts`.
3. **Serial Gen, High-Res QA & Q88 Transcode:** Generate 1 at a time → verify Forwarding Impulse, zero over-labeling, semantic polarity, and `350px` legibility via `read_file` → regenerate if anything feels like a textbook infographic or blurs → lock final `cartoonPrompt` → transcode via `pnpm run editorial:media <raw> -- --slug <slug>`.
