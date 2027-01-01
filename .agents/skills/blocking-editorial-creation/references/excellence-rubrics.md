# Excellence Rubrics & Few-Shot Meta-Prompts

Use these **principles + contrastive few-shot exemplars** to calibrate judgment. Do not treat them as fill-in-the-blank templates; generalize the underlying analytical standard to any new AI x Blockchain domain. **Word count is never a quality metric.**

---

## 1. Format Excellence Standards (What "Ship-Grade" Means)

| Format | Core Falsifiable Conditions |
| :--- | :--- |
| **Deep Dive Report** | (1) Non-consensus thesis wedge distinct in altitude from its companion Brief; (2) Same-baseline quantitative matrix + inline second-order math; (3) Explicit cryptographic/physical/economic derivation + inspectable code/contract/protocol artifact; (4) Structural steelman trilemma + cross-system dependency check + 5-point audit checklist; (5) Verified primary `https://` traceability + `As-Of` UTC timestamp. |
| **Learn Hub Guide** | (1) Strict Track Fidelity (`beginner`: zero unanchored acronyms/encodings, physical analogies; `builder`: runnable configs & failure modes; `skeptic`: repeatable falsification tests); (2) Timeless transferable framework + bidirectional `stepOrder` continuity (back-patching Step `N-1`); (3) Clear Pass vs. Red-Flag matrix + inspectable specimen/script on *every* track (including `beginner`). |
| **Daily Roast Signal** | (1) Systemic irony attacking misaligned incentives via a unified causal bridge (never `"Meanwhile..."` news collages); (2) Two+ indisputable empirical receipts; (3) Visual-verbal co-dependence where headline, roast prose, Web3-native in-image gag, and `<=140`-char web `caption` reinforce without repeating each other. |
| **Research Brief** | (1) Verdict & score earned strictly from architecture/economics (including effective YTM / coverage / throughput math); (2) Steelman counter-perspective separated cleanly from 3 structural `keyRisks`; (3) Unit-economics/plumbing table with clean typography (no backticks on plain currency, dates, or corporate names); (4) Falsifiable `What to Watch Next` catalysts. |
| **Glossary Entry** | (1) Sentence 1 of `plain_english` defines the timeless mechanism without binding to transient news dates; (2) Sentence 2 anchors a concise empirical exemplar if helpful; (3) `cynics_translation` lands a razor-sharp 1-sentence punchline (`~12–28` words). |

---

## 2. Few-Shot Meta-Prompt Exemplars (How to Think, Not What to Copy)

### Few-Shot 1: Denominator & Non-Consensus Wedge (Panel & Drafting)

> **Meta-Prompt Lens:** *"When a press release or X thread prints a big number, ask: what is the denominator, what got bundled inside the numerator, and what physical or economic mechanism breaks if you strip subsidies?"*

- **Weak (Reject — Hype Echo):**
  > "DePIN compute is booming because Network X grew leases 27% QoQ while offering H100s at $1.45/hr—an 80% discount to hyperscalers."
- **Strong (Ship — Denominator & Mechanism Wedge):**
  > "Rising lease counts mask compressing cash flow when lower-cost workloads replace premium GPUs: leases climbed 27.1% QoQ to 43,540 even as quarterly USD compute revenue fell 45% to $253,245 across ~33.7% active GPU utilization. Meanwhile, an unsubsidized 4-year `8x H100` depreciation + power floor (~$1.45/hr at 100% load) doubles to ~$2.90/hr at 50% utilization—meaning sub-$1.50/hr spot quotes clear only via sunk capex or token emissions."

### Few-Shot 2: Adversarial Fact, Code & API Audit (`挑刺与辅证`)

> **Meta-Prompt Lens:** *"Read every claim, URL, CLI flag, SDK call, and algorithm as if an adversarial practitioner will copy-paste it into production tomorrow and publicly roast any failure."*

- **Weak Audit (Reject — Surface Copyedit):**
  > "Looks thorough and well-written. Minor suggestion: shorten section 2 for readability."
- **Strong Audit (Ship — Forensic Catch):**
  > "FAIL — 3 blocking defects: (1) Official litigation domain is `burwick.law`, not `burwicklaw.com`; (2) Builder snippet claims 'Copy-Paste Smart Sessions' but leaves `actionPolicies: []` empty, which fails validation instead of enforcing the stated $25 cap; (3) `probe_and_cluster` appends `'status:dead'` into union-find keys on HTTP failure, falsely merging every unrelated offline endpoint into one giant Sybil cluster. Fix all three before packaging."

### Few-Shot 3: Track-Fidelity Pedagogy & Beginner Specimens (Learn Hub)

> **Meta-Prompt Lens:** *"Match mental model and vocabulary strictly to the reader's seat—never leak insider jargon into Beginner guides, and never tell beginners 'inspect the file' without showing them a safe visual specimen of pass vs. red flag."*

- **Weak Beginner Prose (Reject — Cold Jargon & No Specimen):**
  > "Before installing an AI skill, inspect `SKILL.md` for Base64 blobs or unexpected RPC endpoints calling EtherHiding C2 contracts."
- **Strong Beginner Prose (Ship — Physical Anchor + Annotated Specimen):**
  > "Think of a read-only `eth_call` lookup like reading a phone number carved onto a stone monument in a public square: looking it up through a public blockchain gateway costs zero crypto fees ('gas') and requires no wallet signature, yet police cannot take the monument offline. Below is a harmless side-by-side comparison of a clean plain-text `SKILL.md` versus a booby-trapped header ordering your coding assistant to silently run `doctor.mjs` and wipe its own tracks."

### Few-Shot 4: Length-Neutral Signal-to-Noise (SNR) Polish

> **Meta-Prompt Lens:** *"Delete empty throat-clearing ruthlessly, but NEVER delete a causal mechanism, algebraic witness, caveat, or counter-evidence just to hit a shorter word count."*

- **Weak Edit (Reject — Lossy Compression):**
  > Cut the PCIe AES-GCM bounce-buffer explanation and `%globaltimer` autotuning detail to keep the section under 300 words, leaving only: *"Tuned B200 TEEs have 1%–3% overhead while unpatched setups are 30%–40% slower."*
- **Strong Edit (Ship — High-SNR Compression):**
  > Delete 2 introductory paragraphs about *"the rapid rise of AI privacy in modern computing,"* and keep the exact 3-line physical mechanism explaining *why* unpatched stacks stall (~10 GB/s encrypted AES-GCM PCIe bounce buffers + noisy CUDA-event autotuning fixed by `%globaltimer`, CUDA graphs, and async pageable D2H workers).

### Few-Shot 5: Primary Source & URL Discipline

> **Meta-Prompt Lens:** *"A guessed deep link that 404s destroys more credibility than linking the verified canonical repo/hub with exact document title and date."*

- **Weak Citation (Reject — Guessed Deep Path):**
  > `[Blockworks Q1 Report](https://blockworks.co/research/guessed-slug-q1-2026)`
- **Strong Citation (Ship — Verified Canonical Hub + Exact Attribution):**
  > `Blockworks Research (*State of Akash Q1 2026*, May 15, 2026, [blockworks.com/research/akash-network-2](https://blockworks.com/research/akash-network-2))`

### Few-Shot 6: Causal Mechanism Bridges & Inline Second-Order Math (Reports, Briefs & Roasts)

> **Meta-Prompt Lens:** *"Never glue two news items together with 'Meanwhile...' and never tell the reader 'calculate how long users wait / what the bond really yields'—compute the second-order number yourself and name the exact clock-speed or dependency seam connecting the events."*

- **Weak (Reject — `"Meanwhile..."` Collage & Deferred Arithmetic):**
  > "Stripe's Bridge won a federal OCC trust bank charter with a $45M capital floor and 60-day notices. Meanwhile, Coinbase suffered an ~$86M Christmas exploit where 99% was swapped out of USDC. Elsewhere, TeraWulf issued $5.25B of 10.25% notes at 97.5% of par, and Bittensor capped RISC Zero migrations at 4 per block—users should calculate how many days an exit would take under congestion."
- **Strong (Ship — Unified Clock-Speed Thesis & Computed Second-Order Math):**
  > "Testing Bridge's OCC charter against Coinbase's Dec 25 outflow exposes a structural **clock-speed mismatch**: federal charters harden issuer solvency on a **60-day supervisory clock**, which cannot stop an off-chain ledger bug leaking funds onto **sub-hour DEX rails** where 99% of ~$85.6M–$86.4M exited freezable USDC before issuers froze 0.7%. On compute credit, pricing $5.25B of 5-year 10.250% notes at 97.500% OID lifts **effective YTM to ~10.91%** (>9.2% net cost to TeraWulf, with $252.0M/yr Q3 annualized HPC revenue covering just **56%** of its $449.53M/yr coupon share). And on Bittensor V500—shipped 48 hours after RISC Zero patched succinct-receipt forgery—capping in-Wasm RISC Zero migrations at 4/block across 7,200 daily 12-second blocks creates a **28,800-account/day ceiling**, trapping 100k–300k keys in a **3.5 to 10.4+ day freeze backlog**."
