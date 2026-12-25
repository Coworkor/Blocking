# Contrastive Scouting Meta-Prompts (Few-Shot)

Apply these **contrastive pairs** to train scouting judgment before pitching a batch or seeding `fact-ledger.json`. Generalize the underlying reasoning pattern—never copy old topics verbatim.

---

### Few-Shot 1: Single-Headline Echo vs. Cross-Domain Collision Wedge

> **Meta-Prompt Lens:** *"Ask: if I remove the headline noun, what second independent event from a different lane turns this from a news summary into a structural contradiction?"*

- **Weak (Reject — Single-Event Press Echo):**
  > "Direction 2: Anthropic published 222 Claude-authored cryptography notes on GitHub. Let's summarize what Claude proved about Bitcoin and Zcash."
- **Strong (Ship — 3-Way Collision Wedge):**
  > "Direction 2: Collide Lane A (Anthropic's Dec 22 `2.7 GB` / `222` solo-Claude `crypto-notes` + Symbolic Software's `specification-gap` warning + METR's Dec 22–23 embedded audit exposing internal `RIDs`) against Lane B (Injective `IIP-729` `Frontier` `ML-DSA-65` testnet at `~99%` approval) and Lane C (Coinbase Dec 3 `'Code Red'` exposed-pubkey hygiene). Wedge: *machine-checked syntax volume and classifier theater vs. boring production PQC plumbing (`0` confirmed ECC breaks).*"

---

### Few-Shot 2: Blind Duplication vs. `editorial:inventory -- --check` Serialization

> **Meta-Prompt Lens:** *"Never pitch a broad topic until the CLI proves whether the site already owns it—and tells you which exact step, category, and internal links extend the sequence."*

- **Weak (Reject — Blind Overlap):**
  > "Let's write a new Learn guide covering DePIN security risks and why decentralized compute networks can fail."
- **Strong (Ship — Serialized Continuation With Exact Links):**
  > "After running `pnpm run editorial:inventory -- --check \"Evernode Sashimono DePIN host exploit pause button\"`: Skeptic Steps 1–4 already cover AI pitches, DePIN unit-economics subsidies, TEE/cloud IAM, and ERC-8004 Sybil registries. Pivot to **Skeptic Step 5**: *Auditing DePIN Host Security, Payout Hooks & Governance Kill-Switches*—explicitly cross-linking Step 2 (`/learn/separating-depin-demand-from-token-subsidies/`) and Step 3 (`/learn/auditing-ai-agent-repos-and-on-chain-treasuries/`), anchored in Evernode's Dec 23 `Sashimono` + Registry Hook collapse and shipping a runnable POSIX `sh`/Python 3 auditor."

---

### Few-Shot 3: Dirty Lead / Overlapping-Subset Trap vs. Denominator-Clean Fact Card

> **Meta-Prompt Lens:** *"Treat every secondary-media headline number as contaminated until you hold primary `https://` URLs and confirm whether numerator slices overlap."*

- **Weak (Reject — Unchecked Secondary Lead):**
  > "2026 crypto hacks hit $10B+, proving DePIN and DeFi exploits doubled even after subtracting $6.4B Binance and $8B DPRK!" *(Error: overlapping subsets sum to `$14.4B > $10B+`; no primary URLs.)*
- **Strong (Ship — Denominator-Clean Fact Card):**
  > "Evernode Dec 23: `~210K EVR` + `~592K XAH` initial `Sashimono` drain across `2,000+` accounts + `~2.68M EVR` Registry Hook (`~2.89M EVR` total; `~13.8x` initial EVR drain) — `https://evernode.org/`. Macro context (Chainalysis 2026 preliminary, `https://www.chainalysis.com/`): `$10B+` vs. `~$4.34B` in 2025, explicitly noting that Oct 29 Binance (`~$6.4B`, `~65%`) and DPRK (`~$8B`, `~86%` across `41` attacks) are **overlapping** subsets—never subtract both."

---

### Few-Shot 4: Monotone Doom Slate vs. Balanced Portfolio & Evergreen Harvest

> **Meta-Prompt Lens:** *"A credible skeptic roasts hype with receipts AND stamps working rails when the plumbing is real—while harvesting evergreen Glossary terms so the issue doesn't expire in 72 hours."*

- **Weak (Reject — One-Note Cynicism & Ephemeral News):**
  > "4 Directions for the week: (1) Scroll DAO betrays DeFi, (2) Anthropic proof dump sucks, (3) Evernode gets hacked, (4) Crypto liquidity is dead until mid-2027."
- **Strong (Ship — Counterweighted Stance Mix + Evergreen Concepts):**
  > "Pair 3 skeptical critiques (`INFRASTRUCTURE COPE`, `HIGH HYPE / LOW PROOF`, `STRUCTURAL RISK`) with 1 empirically grounded builder contrast (`x402 + NEAR Intents` Dec 16 merge / Dec 21 launch + `agent.massive.com` live USDC checkout vs. Ben Zhou's AI IPO liquidity warning → `SHIPPING CODE` / `PROCEED WITH GUARDRAILS`), and harvest 4 collision-free evergreen Glossary IDs verified via `editorial:inventory -- --type glossary`: `rogue-internal-deployment`, `specification-gap`, `governance-pause-deadlock`, `cross-chain-payment-intent`."

---

### Few-Shot 5: Abstract Trend vs. 1.5-Second Visual Satire Pre-Check

> **Meta-Prompt Lens:** *"Before reserving a Roast + cartoon slot, test whether the irony renders instantly with `<= 3` concrete objects at phone width."*

- **Weak (Reject — Unfilmable Abstraction):**
  > "Roast idea: *Regulatory and macroeconomic uncertainty creates headwinds for decentralized AI token valuations in Q1 2027.*" *(No physical gag, zero contrast.)*
- **Strong (Ship — Instant `<= 3`-Object Collision):**
  > "Roast idea (`evernode-depin-host-exploit-shutdown-and-relaunch`): (1) Burning server shed labeled `NO PAUSE BUTTON`, (2) calm committee holding `MULTI-DAY VOTE` clipboard, (3) burglar wheeling out `2.89M EVR`. Instantly funny in `<1.5s`, zero prose required to get the joke."
