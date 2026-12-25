# Excellence Rubrics & Few-Shot Meta-Prompts

Use these **principles + contrastive few-shot exemplars** to calibrate judgment. Do not treat them as fill-in-the-blank templates; generalize the underlying analytical standard to any new AI x Blockchain domain. **Word count is never a quality metric.**

---

## 1. Format Excellence Standards (What "Ship-Grade" Means)

| Format | Core Falsifiable Conditions |
| :--- | :--- |
| **Deep Dive Report** | (1) Non-consensus thesis wedge; (2) Same-baseline quantitative comparison matrix; (3) Physical/cryptographic/economic mechanism explaining *why* the bottleneck persists; (4) Actionable 5-point audit checklist; (5) Verified primary `https://` traceability + `As-Of` UTC timestamp. |
| **Learn Hub Guide** | (1) Strict Track Fidelity (`beginner`: zero cold acronyms, concrete analogies; `builder`: runnable configs & failure modes; `skeptic`: repeatable falsification tests); (2) Timeless transferable framework; (3) Clear Pass vs. Red-Flag matrix + inspectable artifact/script. |
| **Daily Roast Signal** | (1) Systemic irony attacking misaligned incentives (not hollow insults); (2) Two+ indisputable empirical receipts; (3) Visual-verbal co-dependence where headline, roast prose, in-image gag, and `<=140`-char web `caption` reinforce without repeating each other. |
| **Research Brief** | (1) Verdict & score earned strictly from architecture/economics; (2) Steelman counter-perspective separated cleanly from 3 structural `keyRisks`; (3) Unit-economics/plumbing table; (4) Falsifiable `What to Watch Next` catalysts. |

---

## 2. Few-Shot Meta-Prompt Exemplars (How to Think, Not What to Copy)

### Few-Shot 1: Denominator & Non-Consensus Wedge (Panel & Drafting)

> **Meta-Prompt Lens:** *"When a press release or X thread prints a big number, ask: what is the denominator, what got bundled inside the numerator, and what physical or economic mechanism breaks if you strip subsidies?"*

- **Weak (Reject — Hype Echo):**
  > "DePIN compute is booming because Network X grew leases 27% QoQ while offering H100s at $1.45/hr—an 80% discount to hyperscalers."
- **Strong (Ship — Denominator & Mechanism Wedge):**
  > "Rising lease counts mask compressing cash flow when lower-cost workloads replace premium GPUs: leases climbed 27.1% QoQ to 43,540 even as quarterly USD compute revenue fell 45% to `$253,245` across `~33.7%` active GPU utilization. Meanwhile, an unsubsidized 4-year `8x H100` depreciation + power floor (`~$1.45/hr` at 100% load) doubles to `~$2.90/hr` at 50% utilization—meaning sub-`$1.50/hr` spot quotes clear only via sunk capex or token emissions."

### Few-Shot 2: Adversarial Fact, Code & API Audit (`挑刺与辅证`)

> **Meta-Prompt Lens:** *"Read every claim, URL, CLI flag, SDK call, and algorithm as if an adversarial practitioner will copy-paste it into production tomorrow and publicly roast any failure."*

- **Weak Audit (Reject — Surface Copyedit):**
  > "Looks thorough and well-written. Minor suggestion: shorten section 2 for readability."
- **Strong Audit (Ship — Forensic Catch):**
  > "FAIL — 3 blocking defects: (1) Official litigation domain is `burwick.law`, not `burwicklaw.com`; (2) Builder snippet claims 'Copy-Paste Smart Sessions' but leaves `actionPolicies: []` empty, which fails validation instead of enforcing the stated `$25` cap; (3) `probe_and_cluster` appends `'status:dead'` into union-find keys on HTTP failure, falsely merging every unrelated offline endpoint into one giant Sybil cluster. Fix all three before packaging."

### Few-Shot 3: Track-Fidelity Pedagogy (Learn Hub)

> **Meta-Prompt Lens:** *"Match mental model and vocabulary strictly to the reader's seat—never leak insider jargon into Beginner guides, and never feed hand-wavy metaphors to Builders."*

- **Weak Beginner Prose (Reject — Cold Jargon):**
  > "Avoid paying L1 gas by routing MCP calls over Base with EIP-3009."
- **Strong Beginner Prose (Ship — Plain-English Anchor):**
  > "Instead of paying dollar-sized main Ethereum network fees ('Layer-1 gas') for a half-cent lookup, software settles digital USDC dollars on Base (a faster Ethereum Layer-2 network) using an EIP-3009 permission slip—a signed, one-time digital IOU—when calling a Model Context Protocol (MCP) tool connector."

### Few-Shot 4: Length-Neutral Signal-to-Noise (SNR) Polish

> **Meta-Prompt Lens:** *"Delete empty throat-clearing ruthlessly, but NEVER delete a causal mechanism, caveat, or counter-evidence just to hit a shorter word count."*

- **Weak Edit (Reject — Lossy Compression):**
  > Cut the PCIe AES-GCM bounce-buffer explanation and `%globaltimer` autotuning detail to keep the section under 300 words, leaving only: *"Tuned B200 TEEs have 1%–3% overhead while unpatched setups are 30%–40% slower."*
- **Strong Edit (Ship — High-SNR Compression):**
  > Delete 2 introductory paragraphs about *"the rapid rise of AI privacy in modern computing,"* and keep the exact 3-line physical mechanism explaining *why* unpatched stacks stall (`~10 GB/s` encrypted AES-GCM PCIe bounce buffers + noisy CUDA-event autotuning fixed by `%globaltimer`, CUDA graphs, and async pageable D2H workers).

### Few-Shot 5: Primary Source & URL Discipline

> **Meta-Prompt Lens:** *"A guessed deep link that 404s destroys more credibility than linking the verified canonical repo/hub with exact document title and date."*

- **Weak Citation (Reject — Guessed Deep Path):**
  > `[Blockworks Q1 Report](https://blockworks.co/research/guessed-slug-q1-2026)`
- **Strong Citation (Ship — Verified Canonical Hub + Exact Attribution):**
  > `Blockworks Research (*State of Akash Q1 2026*, May 15, 2026, [blockworks.com/research/akash-network-2](https://blockworks.com/research/akash-network-2))`
