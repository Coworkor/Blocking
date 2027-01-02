# Canonical 5-Field JSON Image Prompt Schema

Every prompt embedded in `src/content/roasts/<slug>.json` (`cartoonPrompt`) and sent to `image-generator` (Nano Banana 3) uses this strict **5-field JSON object** enforced by `editorial:verify`.

---

## Required 5 Fields

| JSON Key | Chinese Concept | Purpose & Rules |
| :--- | :--- | :--- |
| `task_name` | **任务名** | Concise slug + propagation-format tag (e.g., `"defi-bailout-thermal-receipt-flatlay"`). |
| `intent_and_usage` | **意图 / 使用场景与预期目标** | `16:9` zero-context viral artifact for X/Telegram/blocking.net + *Forwarding Impulse* target (double-take, dunk ammo, or cutaway reveal). |
| `visual_concept` | **画面设计创意** | Single non-split-screen propagation format & camera topology (overhead flat-lay, X-ray monitor, macro bottle, 2am POV, candid wide shot), authentic physics/lighting, and deadpan irony. |
| `core_elements` | **画面核心元素** | `<= 3` dominant focal zones carrying **exact double-quoted deadpan vernacular strings** on native object planes; secondary surfaces explicitly blank (zero lapel micro-carriers). |
| `other_requirements` | **其他要求** | Structured object with `style` (medium chosen purely to maximize artifact verisimilitude), `composition` (`16:9`, Gestalt hierarchy, `350px` legibility), `typography_and_lettering` (native object print/UI type), and `text_accuracy` (`Render ALL double-quoted strings verbatim with zero typos or stray gibberish`). |

---

## Few-Shot JSON Exemplars (Zero Split-Screen, Maximum Shareability)

### Exemplar 1 — Found-Artifact Double-Take (Overhead Thermal Receipt Macro)
- **Web `caption` (empirical receipt, zero verbatim echo, `<= 140` chars):** `Aave cleared 52,964 WETH on Ethereum eight months post-exploit via a $63M DAO rescue, leaving 29,835 WETH on Arbitrum in court.`
- **5-Field JSON Prompt:**
```json
{
  "task_name": "aave-kelp-thermal-receipt-flatlay",
  "intent_and_usage": "16:9 zero-context Found-Artifact meme for X and Telegram designed to trigger an instant screenshot-and-forward impulse in DeFi group chats by subverting 'immutable lending' into a deadpan itemized bailout receipt.",
  "visual_concept": "Harsh overhead fluorescent 35mm macro flat-lay photograph of a slightly crumpled, authentic white thermal paper receipt lying across a matte dark-slate desk corner with a faint coffee ring in the negative space. Real thermal curl, subtle paper creases, and dot-matrix print imperfections create an uncanny 0.4-second 'is this real?' double-take—zero cartoon characters, zero split-screen arrows.",
  "core_elements": [
    "Receipt header (Element 1, top center): crisp black dot-matrix thermal heading reading verbatim \"DEFI BAILOUT EXPRESS\".",
    "Itemized body (Element 2, center): stark aligned thermal lines reading verbatim \"WAIT TIME: 8 MOS\", \"MAINNET BURN: $83.7M\", and \"ARBITRUM: SEE JUDGE\".",
    "Bottom total rule (Element 3, lower center): bold double-ruled black subtotal line reading verbatim \"IMMUTABILITY: $0.00\" above a tiny blank tear edge with ZERO barcode micro-text."
  ],
  "other_requirements": {
    "style": "Uncanny hyper-real overhead 35mm flash/fluorescent documentary macro photography with authentic paper grain and slight edge curl—strictly NO illustration, NO 3D clay, NO neon glow.",
    "composition": "16:9 horizontal flat-lay filling ~70% vertical height with the slightly angled receipt centered over clean dark slate negative space so every line pops cleanly at 350px mobile width.",
    "typography_and_lettering": "Authentic monospaced black thermal dot-matrix receipt ink matching paper curvature and subtle crease shadows.",
    "text_accuracy": "Render ONLY these five exact double-quoted strings verbatim with zero extra store numbers, timestamps, addresses, or gibberish: \"DEFI BAILOUT EXPRESS\", \"WAIT TIME: 8 MOS\", \"MAINNET BURN: $83.7M\", \"ARBITRUM: SEE JUDGE\", and \"IMMUTABILITY: $0.00\"."
  }
}
```

### Exemplar 2 — Structural Cutaway (Airport Baggage X-Ray Exposure)
- **Web `caption` (empirical receipt, `<= 140` chars):** `Ten hosted agent nodes sharing one cloud region inherit the exact same outage blast radius no matter how many tokens wrap them.`
- **Prompt Pattern Summary:** Real-looking dark airport security X-ray screen showing one sleek matte-black briefcase labeled `"DECENTRALIZED AI"` passing across the conveyor; the translucent amber/cyan X-ray silhouette exposes a single tangled power strip plugged into one outlet tag `"us-east-1"`. Zero characters shouting, zero left-vs-right comparison diagram—pure instant visual truth readers save to drop in future outage threads.
