# Canonical 5-Field JSON Image Prompt Schema

Every cartoon prompt embedded inside `src/content/roasts/<slug>.json` (`cartoonPrompt`) and sent to `image-generator` (Nano Banana 3) uses a strict **5-field JSON object** enforced by `editorial:verify`.

---

## Required 5 Fields

| JSON Key | Chinese Concept | Purpose & Rules |
| :--- | :--- | :--- |
| `task_name` | **任务名** | Concise slug + aesthetic tag (e.g., `"http-402-retro-vending-kiosk"`). |
| `intent_and_usage` | **意图 / 使用场景与预期目标** | `16:9` social lead visual for X/Telegram/blocking.net + the exact `<1.5s` emotional/comedic snap expected. |
| `visual_concept` | **画面设计创意** | Tight single-gag choreography (`75–85%` foreground density), assigned medium & color mood, and clear irony polarity. |
| `core_elements` | **画面核心元素** | `2–3` foreground actors/props with **exact double-quoted verbatim strings** and explicit placement/expression. |
| `other_requirements` | **其他要求** | Structured object with `style` (medium + palette), `composition` (`16:9`, mobile legibility, clean text zones), `typography_and_lettering` (medium-native lettering), and `text_accuracy` (`Render ALL double-quoted strings verbatim with zero typos or stray gibberish`). |

---

## Few-Shot JSON Exemplars (Contrasting Mediums + Caption Division)

### Exemplar 1 — Retro Neon Photo-Meme (Positive Engineering Contrast)
- **Web `caption` (complementary data punchline, `<= 140` chars):** `While legacy $0.30 + 2.9% card rails choke sub-cent calls, EIP-3009 USDC settles $0.001–$0.01 machine tolls in milliseconds.`
- **5-Field JSON Prompt:**
```json
{
  "task_name": "http-402-retro-neon-vending-kiosk",
  "intent_and_usage": "16:9 viral X/Telegram visual contrasting working sub-cent HTTP 402 USDC machine settlement against legacy $0.30 card interchange floors.",
  "visual_concept": "Cinematic night-time 35mm neon street photography of a gleaming chrome retro-futuristic data vending kiosk glowing electric cyan with a marquee reading \"HTTP 402\". On the left, a sleek miniature desktop bot cheerfully slides a tiny glowing blue coin tagged \"$0.01 USDC\" into the slot and catches a bright stack of crisp API receipts; on the right, a giant oversized angry red plastic credit card labeled \"$0.30 FEE\" jams hopelessly sideways in the coin return chute, sparking and bouncing into a wire trash bin.",
  "core_elements": [
    "Center kiosk marquee: gleaming brushed-chrome vintage vending machine lit in electric cyan and warm magenta neon with crisp backlit lettering reading verbatim \"HTTP 402\".",
    "Left foreground hero: cute glossy white-and-cyan mini service robot effortlessly inserting a tiny glowing digital coin stamped verbatim \"$0.01 USDC\" while fresh paper data tickets pour out.",
    "Right foreground foil: comically oversized glossy red credit card stamped verbatim \"$0.30 FEE\" violently wedged/rejected out of the tiny slot and tumbling toward a metal wastebasket."
  ],
  "other_requirements": {
    "style": "Cinematic 35mm night photography with vivid cyan/magenta neon reflections on wet pavement, realistic brushed chrome, shallow depth of field, zero monochrome crosshatching.",
    "composition": "16:9 horizontal medium shot filling ~80% of the frame with the kiosk, mini-bot, and rejected giant red card; clean negative space around the top marquee.",
    "typography_and_lettering": "Crisp backlit retro marquee letters for \"HTTP 402\", clean debossed coin engraving for \"$0.01 USDC\", and bold white embossed credit-card lettering for \"$0.30 FEE\".",
    "text_accuracy": "Render all double-quoted strings verbatim (\"HTTP 402\", \"$0.01 USDC\", \"$0.30 FEE\") with zero typos or extra stray words."
  }
}
```

### Exemplar 2 — Tactile 3D Claymation (Domain-Generalized: Circular Synthetic Metrics)
- **Web `caption` (complementary data punchline, `<= 140` chars):** `Recycling synthetic outputs across affiliated wallets inflates raw transaction charts without adding one outside paying buyer.`
- **Prompt Pattern Summary:** Vivid stop-motion claymation diorama of a conveyor belt bent into a closed circle passing a single shiny plastic coin between two identical masked toy bots beneath a proud ticker reading `"VOLUME: $10M"`, with a tiny dusty piggy bank outside the loop tagged `"NET NEW $: $0"`. Notice how the **in-image gag lands immediately**, while the **web caption names the exact mechanism** without repeating the image text.
