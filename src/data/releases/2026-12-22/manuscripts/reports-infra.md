# BLOCKING Infrastructure Monographs — Release Bundle (2026-12-22)

Pure-flow institutional report manuscripts prepared for the `2026-12-22` editorial release. Zero `.mdx` imports or JSX tags; all inline glossary anchors use bracketed term-ID surface syntax.

---

# Report 1: Verifiable Inference (`verifiable-inference-zkml-vs-tee`)

```yaml
slug: "verifiable-inference-zkml-vs-tee"
title: "Verifiable Inference: Confidential GPUs, Commit-and-Prove ZK-ML & Optimistic ML"
subtitle: "Benchmarking TensorRT-LLM Blackwell %globaltimer telemetry, FlashProve commit-and-prove SNARKs, Lattice Jolt/DeepProve tradeoffs, and ORA opML challenge windows"
category: "Zero-Knowledge"
readingTime: "13 min read"
publishedAt: "2026-12-22"
keyTakeaways: ["Optimized NVIDIA Blackwell B200 Confidential Computing incurs just 1%–3% typical throughput overhead (96.1%–98.2% retained on DeepSeek-R1—1.8%–3.9% delta—and +1.2%–4.3% TPOT) via %globaltimer autotuning and CUDA graphs, whereas unpatched eager-mode/AES-GCM PCIe bounce-buffer stacks hit a 30%–40% slowdown trap.","Circuit-compiled ZK-ML (EZKL/Halo2) caps practically around ~10M–30M parameters before multi-hour proving; FlashProve proves 400B Llama 4 Maverick MoE (~17B active) at ~50–110 tok/s (~70x–95x single-H100 overhead vs. raw vLLM, 4–19MB proofs) only under 4-bit integerized weights, greedy decode, a 1,024-token cap, and a ~39m offline weight commit.","With 81.6% of 32,602 ERC-8004 listings across 13 blockchains failing agent-behavior checks across 819 clustered seller groups (arXiv:2612.15892), production architectures pair B200/H100 TEEs for streaming synthesis with compact ZK-ML or Lattice Jolt/DeepProve circuits strictly on high execution-blast-radius capital gates."]
metrics: [{"label":"B200 CC Throughput Loss","value":"1%–3%","delta":"96.1%–98.2% Retained · TRT-LLM"},{"label":"Unpatched CC Slowdown Trap","value":"30%–40%","delta":"Eager Mode · ~10 GB/s PCIe"},{"label":"FlashProve 400B MoE Speed","value":"50–110/s","delta":"~70x–95x vs vLLM · 4-bit/1024t"},{"label":"EZKL / Halo2 Practical Cap","value":"10M–30M","delta":"Params Before Multi-Hr Prove"}]
```

## Non-Consensus Thesis: Why Endpoint Claims Fail Without Execution Proof

The consensus debate around [[verifiable-inference|verifiable inference]] traps teams between two false extremes: crypto-purists claiming zero-knowledge proofs already verify frontier LLMs trustlessly at production speeds, and cloud pragmatists claiming hardware enclaves deliver effortless zero-cost privacy out of the box. Both misread 2025–2026 systems telemetry.

Start with why execution verification is non-negotiable in open agent markets. Whenever an off-chain compute node charges per call to score a credit line, route treasury capital, or adjudicate a claim, the buyer faces asymmetric principal-agent exposure: [[inference-arbitrage|inference routing arbitrage]] and silent endpoint decay. Empirical snapshots of 32,602 protocol-claiming [[erc-8004|ERC-8004]] listings across 13 blockchains in August 2026 ([arXiv:2612.15892](https://arxiv.org/abs/2612.15892)) showed that only 20.4% exposed a responding endpoint and just 18.4% behaved like functional agents, while 13.9% of passing profiles failed within six days despite immutable on-chain registry pointers—and identity graph clustering collapsed those listings into 819 seller groups (the top ten controlling 94% of claims and the top two 70%, degrading naive seller-leaked reputation screens from 0.998 to 0.518 PR-AUC on unseen operators). Static metadata proves neither model identity nor runtime liveness.

Closing that accountability gap splits across three production rails—hardware [[tee-attestation|TEE remote attestation]], cryptographic [[zkml|ZK-ML]], and bonded [[optimistic-ml|Optimistic ML]]—each governed by unforgiving hardware and arithmetic denominators. Enabling Confidential Computing on NVIDIA Blackwell `B200` and Hopper `H100` GPUs limits throughput loss to **1%–3%** on `B200` (**96.1%–98.2%** retained on DeepSeek-R1, a `1.8%–3.9%` throughput delta) and **<5%** (`~1%–5%` at large batch sizes) on `H100` *only* when inference stacks replace broken CUDA-event timing with GPU `%globaltimer` registers, CUDA graphs, and asynchronous pageable host-device copy workers; naive eager-mode deployments fall straight into a **30%–40%** slowdown trap driven by `~10 GB/s` encrypted PCIe bounce buffers ([arXiv:2608.26575](https://arxiv.org/abs/2608.26575)). Meanwhile, [[commit-and-prove-zkml|commit-and-prove ZK-ML]] (`FlashProve`) shattered historical `150s/tok` CPU proving bottlenecks by streaming `400B` Llama 4 Maverick MoE (`~17B` active parameters) at **~50–110 tok/s** on a single `H100`, yet still imposes a **~70x–95x** GPU overhead vs. raw `vLLM`, `4–19MB` proof sizes, 4-bit integerized weights, greedy decoding, a `1,024`-token context ceiling, and a `~39m` offline weight commitment. Production systems do not pick one ideology; they partition execution rigor by [[execution-blast-radius|execution blast radius]].

## Same-Baseline Verification Matrix (2025–2026 Telemetry)

| Verification Architecture | Core Trust Anchor | Runtime Overhead / Throughput (Explicit Baseline) | Practical Model & Precision Envelope | Proof / Quote Artifact & Finality | Primary Failure Mode |
| --- | --- | --- | --- | --- | --- |
| **Blackwell `B200` TEE** (`TensorRT-LLM`, `arXiv:2608.26575`) | Silicon root keys (Intel TDX / AMD SEV-SNP + NVIDIA CC) | `1%–3%` typical CC loss (`96.1%–98.2%` retained / `1.8%–3.9%` DeepSeek-R1 delta; `+1.2%–4.3%` TPOT, concurrency 1–16) | Frontier dense & MoE LLMs (e.g., DeepSeek-R1 `32K` in / `1K` out, native FP8/FP4) | Signed [[attestation-quote|hardware attestation quote]]; sub-second streaming | Microarchitectural side-channels & silicon vendor trust |
| **Hopper `H100` TEE** (Optimized vs. Unpatched Stack) | Silicon root keys (TDX/SEV-SNP + Hopper CC) | `<5%` (`~1%–5%` large batch) optimized vs. `30%–40%` trap on unpatched eager stacks | 7B–70B+ production LLMs (single- or multi-GPU NVLink) | Signed hardware quote; sub-second vs. PCIe copy serialization | Saturated `~10 GB/s` AES-GCM PCIe bounce buffers |
| **Circuit ZK-ML** (`EZKL` / `Halo2`) | Cryptographic soundness (Plonkish / KZG) | Seconds on tiny MLPs; multi-hour proving above cap | `~10M–30M` parameters practical ceiling (risk, policy, credit models) | Succinct `KB`-scale [[zk-snark|zk-SNARK]]; off-chain prover-bound finality | Prover RAM exhaustion & quantization drift past ~30M |
| **Sumcheck / Lookup ZK-ML** (`DeepProve`, `Lattice Jolt`) | Cryptographic soundness (sumcheck GKR / post-quantum lattice) | `DeepProve` orders faster vs. circuits; `Lattice Jolt` `2–3x` faster than prior Jolt | Compact-to-mid neural layers & zkVM execution traces | `Lattice Jolt` `<100KB` proofs; seconds-scale CPU verification | Proof bandwidth / depth scaling on full frontier LLMs |
| **Commit-and-Prove ZK-ML** (`FlashProve` / `arXiv:2611.33741`) | Cryptographic binding to offline committed weights | `~50–110 tok/s` (`~70x–95x` single-H100 vs. raw `vLLM`); vs. `150s/tok` CPU baseline | `400B` Llama 4 Maverick MoE (`~17B` active), `4-bit` int weights, greedy, `1,024`-tok cap, `~39m` commit (`2611.33741` adds `bf16`/`fp8`/`mxfp4`) | `4–19MB` proofs (`18.78MB` block ref); verified in seconds on CPU | `~70x–95x` GPU tax, strict decode/length caps, multi-MB L1/L2 calldata |
| **Optimistic ML** (`ORA opML`) | `1-of-N` honest challenger + slashed collateral | `0%` proving overhead in uncontested happy path | Multi-billion open-weight models via deterministic kernels | Bonded output commitment; multi-minute dispute window | Cross-driver floating-point divergence & bond under-pricing |

## Architectural & Physical Mechanisms

### 1. Confidential GPU Physics: Why Unpatched Stacks Lose 30%–40%

Inside an enterprise Confidential Computing enclave, CPU isolation (`Intel TDX` or `AMD SEV-SNP`) pairs with encrypted GPU memory and hardware-enforced PCIe protection on NVIDIA Hopper `H100` and Blackwell `B200` silicon so host administrators with root OS privileges cannot dump weights or user prompts from system RAM or HBM/VRAM. Upon request completion, the hardware signs an [[attestation-quote|attestation quote]] binding container image measurements, weight hashes, and nonce-fresh transcripts to manufacturer-fused keys.

Why, then, do stock Confidential GPU deployments suffer catastrophic slowdowns while tuned benchmarks approach native parity? [arXiv:2608.26575](https://arxiv.org/abs/2608.26575) and NVIDIA `TensorRT-LLM` profiling isolate three physical bottlenecks in the host-to-GPU boundary:

1. **AES-GCM PCIe Bounce-Buffer Saturation (`~10 GB/s` Ceiling):** In Confidential Computing mode, DMA transfers between CPU RAM and GPU memory cannot traverse PCIe in plaintext; host-to-device and device-to-host copies route through software-encrypted AES-GCM bounce buffers capping effective PCIe transfer throughput around `~10 GB/s`. Stock frameworks executing eager-mode token loops stall repeatedly on synchronous pinned-memory readbacks and small kernel launches.
2. **CUDA Event Timing Instability & `%globaltimer`:** Under encrypted command channels, standard CUDA event timing used by kernel autotuners becomes noisy or restricted, mis-selecting slow GEMM tactics. Replacing event polls with the GPU's internal hardware `%globaltimer` register restores deterministic tactic selection without leaking enclave state.
3. **CUDA Graphs & Asynchronous Readback Workers:** Capturing inference decode loops inside CUDA graphs amortizes encrypted command submission, while offloading token sampling readbacks to asynchronous pageable worker threads overlaps PCIe encryption with compute.

With those patches applied across an 8-GPU `B200` cluster serving long-context `DeepSeek-R1` (`32K` input, `1K` output, concurrency `1–16`), `TensorRT-LLM` retains **96.1%–98.2%** of non-confidential throughput (`1.8%–3.9%` loss on `DeepSeek-R1`, within `arXiv:2608.26575`'s `1%–3%` B200 overhead envelope) with only **+1.2% to +4.3%** increase in time-per-output-token (`TPOT`), while optimized `H100` stacks hold large-batch overhead **<5%** (`~1%–5%`). Skip those runtime adaptations—and run unpatched eager PyTorch stacks—and encrypted bounce buffers immediately impose the **30%–40%** throughput penalty.

### 2. The ZK-ML Pareto Frontier: Circuits, Sumcheck, and Commit-and-Prove

Pure [[zkml|ZK-ML]] eliminates silicon vendor trust entirely by generating a mathematical [[validity-proof|validity proof]] that output `Y` followed deterministically from committed weights `W` and prompt `X`. Historically, monolithic arithmetization hit a brick wall: neural networks rely on floating-point matrix multiplications and smooth non-linearities (`SiLU`, `GELU`, `Softmax`), whereas finite-field circuits require fixed-point integer quantization and expensive lookup tables.

- **Monolithic Plonkish Circuits (`EZKL` / `Halo2`):** Compiling ONNX graphs into `Halo2` circuits produces succinct `KB`-scale proofs ideal for on-chain settlement, yet polynomial FFT memory explodes rapidly—capping practical `EZKL` deployments around **~10M–30M parameters** before prover runtimes stretch into hours.
- **Sumcheck & Lookup Architectures (`DeepProve`, `Lattice Jolt`):** Lagrange's `DeepProve` replaces monolithic circuit FFTs with multilinear sumcheck and GKR protocols, delivering substantially faster proving over deep feedforward and attention layers than circuit compilers. Concurrently, `Lattice Jolt` substitutes lattice-based cryptography inside lookup-centric zkVM execution ("Just One Lookup Table"), achieving **2–3x** prover speedups alongside post-quantum security and compact **<100KB** proofs.
- **Commit-and-Prove LLM Proving (`FlashProve` & `FlashProve-Next`):** Released by Anthropic and academic collaborators ([github.com/anthropics/FlashProve](https://github.com/anthropics/FlashProve)), `FlashProve` decouples weight commitment from per-query generation. A provider spends **~39 minutes** offline committing to model weights—valid across millions of subsequent requests—and then proves a `400B` Llama 4 Maverick Mixture-of-Experts checkpoint (`~17B` active parameters per token) at **~50–110 tok/s** on a single `H100` (`4–19MB` proofs, `18.78MB` reference block, CPU-verifiable in seconds), collapsing historical `150s/tok` CPU proving barriers. Crucially, however, those headline numbers carry strict denominators: **~70x–95x** single-H100 GPU compute overhead compared to raw `vLLM`, mandatory **4-bit integerized weights**, **greedy decoding**, and a **1,024-token context ceiling**. Follow-on work in `FlashProve-Next` ([arXiv:2611.33741](https://arxiv.org/abs/2611.33741)) targets native `bf16`, `fp8`, and `mxfp4` checkpoints used by production APIs without integer-surrogate retraining, yet multi-megabyte proofs (`4–19MB`) still bypass direct L1 gas verification in favor of off-chain verifiers or recursive compression.

### 3. Optimistic ML (`ORA opML`) and Blast-Radius Partitioning

[[optimistic-ml|Optimistic ML]] frameworks such as `ORA opML` bypass cryptographic proving altogether in the uncontested path. An operator executes inference natively over deterministic fixed-point kernels and posts an output commitment secured by a slashable bond. During a multi-minute challenge window, permissionless verifiers re-run the execution; any mismatch triggers an interactive bisection fraud proof on-chain that isolates the offending layer and slashes the operator. Because `opML` removes proving overhead at the cost of challenge-window latency and strict cross-GPU determinism engineering, it fits asynchronous workflows (content attribution, batch evaluation, non-urgent treasury analytics) rather than sub-second autonomous trading.

Mature production stacks align [[verifiable-compute|verifiable compute]] cost directly to [[execution-blast-radius|execution blast radius]]: open-ended token generation runs inside `%globaltimer`-tuned `B200`/`H100` TEEs with continuous quote logging, while deterministic capital-allocation gates (collateral thresholds, drawdown stops, and [[session-keys|session keys]] policy enforcement) execute through compact `EZKL`, `DeepProve`, or `Lattice Jolt` validity circuits verified directly on-chain.

## 5-Point Verifiable Inference Audit Checklist

1. **Audit the TEE Runtime Stack Before Accepting Overhead Claims:** Do not assume an `H100` or `B200` Confidential VM runs at `1%–3%` or `<5%` overhead. Inspect serving telemetry for `TensorRT-LLM` CUDA graphs, `%globaltimer` kernel autotuning, and asynchronous pageable readback paths; unpatched eager-mode stacks silently absorb a `30%–40%` PCIe AES-GCM bounce-buffer penalty.
2. **Verify Quote Freshness & Nonce Binding, Not Just Static Certificates:** Require per-request or session-bound [[attestation-quote|attestation quotes]] embedding a verifier-supplied challenge nonce, exact model weight digests, and container measurements checked against live Intel/AMD/NVIDIA revocation CRLs—never rely on static registry badges like unverified `ERC-8004` metadata.
3. **Interrogate ZK-ML Benchmarks for Quantization, Context, and Compute Multipliers:** Whenever a vendor cites `50–110 tok/s` `FlashProve` throughput, verify whether their deployment requires 4-bit integerized weights, greedy `temp=0` decoding, a `1,024`-token cap, a `~39m` offline commit, and a `~70x–95x` GPU cost premium vs. raw `vLLM`—or whether native `bf16`/`fp8` support (`arXiv:2611.33741`) is actually shipped.
4. **Check On-Chain Verification Economics vs. Proof Size:** Confirm where proofs actually verify. `4–19MB` commit-and-prove SNARKs cannot verify naively inside standard EVM L1 calldata without recursive folding or dedicated DA blobs, whereas `<100KB` `Lattice Jolt` or `KB`-scale `EZKL` proofs settle directly on-chain for compact `<=30M`-parameter policy gates.
5. **Stress-Test `opML` Bonds Against Maximum Extractable Value:** For `ORA opML` or bonded inference networks, verify that operator collateral strictly exceeds the profit from one unchallenged spoofed inference inside the challenge window, and confirm deterministic execution pins identical driver/kernel versions across challengers.

---

**Sources & As-Of (2026-12-22 UTC):**
- [arXiv:2608.26575 — Benchmarking Confidential Computing Performance on NVIDIA Blackwell GPUs](https://arxiv.org/abs/2608.26575) & [NVIDIA Technical Blog](https://developer.nvidia.com/blog/enabling-private-high-performance-production-ai-inference-with-nvidia-confidential-computing/) (`B200` `TensorRT-LLM` `1%–3%` typical overhead / `96.1%–98.2%` retained or `1.8%–3.9%` loss on `DeepSeek-R1` / `+1.2%–4.3%` TPOT via `%globaltimer`, CUDA graphs & async pageable D2H workers; `H100` `<5%` optimized vs. `30%–40%` unpatched eager-mode/AES-GCM `~10 GB/s` PCIe bounce-buffer trap), plus [NVIDIA/attestation-sdk](https://github.com/NVIDIA/attestation-sdk) (`nvattest`) and [NVIDIA/nvtrust](https://github.com/NVIDIA/nvtrust).
- [GitHub: anthropics/FlashProve](https://github.com/anthropics/FlashProve) (`400B` Llama 4 Maverick MoE `~17B` active at `~50–110 tok/s`, `~70x–95x` single-H100 overhead vs. raw `vLLM`, `4–19MB` proofs / `18.78MB` ref, 4-bit integerized weights, greedy decode, `1,024`-token cap, `~39m` offline commit vs. `150s/tok` historical CPU) and [arXiv:2611.33741 — FlashProve-Next: Verifiable Inference for Production LLM APIs](https://arxiv.org/abs/2611.33741) (native `bf16`/`fp8`/`mxfp4` production proving research).
- [arXiv:2612.15892 — Screening and Monitoring AI Agents in a Permissionless Market (ERC-8004)](https://arxiv.org/abs/2612.15892) (13-chain audit of `32,602` listings: `20.4%` responding endpoints, `18.4%` agent-like responses, `13.9%` six-day failure drift, `819` seller groups with top 10 holding `94%`).
- Comparative ZK-ML & optimistic baselines from [zkonduit/ezkl](https://github.com/zkonduit/ezkl) (`Halo2` `~10M–30M` practical parameter cap), `Lattice Jolt` (`<100KB` proofs, `2–3x` speedup), `DeepProve` (Lagrange sumcheck proving), and `ORA opML` ([ora-io/opml](https://github.com/ora-io/opml), [arXiv:2401.17555](https://arxiv.org/abs/2401.17555)).

---

# Report 2: Decentralized Compute Unit Economics (`decentralized-compute-unit-economics`)

```yaml
slug: "decentralized-compute-unit-economics"
title: "Decentralized Compute vs. Hyperscalers: Unit Economics & Interconnect Reality"
subtitle: "Benchmarking H100/B200 spot spreads against 4-year server amortization, Akash Q4 2025–Q1 2026 revenue compression, and the InfiniBand vs. OpenDiLoCo training divide"
category: "DePIN & Compute"
readingTime: "13 min read"
publishedAt: "2026-12-22"
keyTakeaways: ["Four-year bare-metal amortization on an 8x H100 node ($250k–$320k; $25k–$35k per GPU) yields ~$1.12/hr in hardware depreciation plus ~$0.33/hr in power—a ~$1.45/hr cost floor at 100% load that doubles to ~$2.90/hr at 50% cluster utilization.","DePIN and aggregator spot H100 quotes ($1.15–$3.50/hr, median ~$1.80–$2.80/hr; B200 $3.10–$4.50+/hr) severely undercut AWS/GCP list rates ($6.88–$12.29+/hr), yet Akash telemetry shows rising leases masking shrinking USD receipts: Q4 2025 hit 34,300 new leases (+28% QoQ) while GPUs fell 16% to 587 and USD revenue fell 46% to ~$461k, followed by Q1 2026 at 43,540 leases (+27.1% QoQ) and $253,245 compute revenue (-45% QoQ) ahead of Mainnet 17 BME (March 23, 2026; >$5M cumulative).","Synchronous multi-node frontier training remains locked behind 900 GB/s NVLink and 400–800 Gbps NDR/HDR InfiniBand fabrics, confining WAN-distributed training to sparse outer-step synchronization algorithms like Prime Intellect's OpenDiLoCo."]
metrics: [{"label":"DePIN H100 Spot Median","value":"$1.80–2.80","delta":"per H100-hr vs $6.88+ Cloud"},{"label":"H100 Cost Floor (50% Util)","value":"~$2.90/hr","delta":"~$1.45/hr @ 100% · 4yr Amort"},{"label":"Akash Q1 2026 Compute Rev","value":"$253,245","delta":"-45% QoQ · 43,540 Leases"},{"label":"NVLink / InfiniBand Wall","value":"900 GB/s","delta":"NVLink + 400–800G IB Fabric"}]
```

## Non-Consensus Thesis: Lease Count Growth Is Not Cash Breakeven

[[depin|DePIN]] compute narratives routinely present a seductive one-slide arbitrage: hyperscalers charge **$6.88–$12.29+/hr** list for on-demand NVIDIA `H100` GPUs, while decentralized marketplaces and GPU aggregators quote `$1.15–$3.50/hr` (median **~$1.80–$2.80/hr** for `H100` and `$3.10–$4.50+/hr` for `B200`). Bulls extrapolate that 60%–80% spread into hyperscaler obsolescence; skeptics dismiss the entire decentralized sector as token-washed gaming rigs.

Empirical telemetry from late 2025 through 2026 invalidates both caricatures. First, bare-metal unit economics establish an unforgiving cash floor: a `$25k–$35k` `H100` inside a `$250k–$320k` 8x node amortized over 4 years costs **~$1.12/hr** in hardware depreciation plus **~$0.33/hr** in power (`~$1.45/hr` at 100% load), rising to **~$2.90/hr** at realistic 50% [[cluster-utilization|cluster utilization]] before colocation rent, networking, or support overhead. Any decentralized supplier clearing `$1.15–$1.80/hr` on spot `H100` capacity is either monetizing already-sunk capital or leaning on [[token-emissions|token emissions]] to cover depreciation.

Second, protocol dashboards frequently confuse deployment activity with sustainable dollar revenue. **Akash Network** grew new leases by **+28% QoQ** in Q4 2025 (`34,300` new leases) and another **+27.1% QoQ** in Q1 2026 (`43,540` new leases), crossing **>$5M** in cumulative network revenue. Yet over those exact two quarters, active GPUs contracted **-16% QoQ** to **587** total GPUs in Q4 2025, while USD revenue fell **-46% QoQ** to **~$461k** in Q4 2025 as `AKT` weakened and dropped another **-45% QoQ** to **$253,245** in Q1 2026—exposing why Akash rolled out **Mainnet 17** [[burn-mint-equilibrium|Burn-Mint Equilibrium (BME)]] on **March 23, 2026**. Finally, synchronous frontier training remains bounded by `900 GB/s NVLink` and `400–800 Gbps` NDR/HDR `InfiniBand`, separating colocated inference from WAN-distributed sparse training like Prime Intellect's [[opendiloco|OpenDiLoCo]].

## Same-Baseline Pricing, Amortization & Topology Matrix

| Compute Tier / Architecture | H100 Hourly Price (per GPU-hr) | B200 Hourly Price (per GPU-hr) | Interconnect Fabric | Amortization / Margin Reality (4-Yr Baseline) | Viable Workload Envelope |
| --- | --- | --- | --- | --- | --- |
| **Hyperscalers** (AWS / GCP List) | `$6.88–$12.29+/hr` (on-demand list; lower on multi-yr commits) | Bundled enterprise capacity blocks | `900 GB/s` NVLink + `400–800 Gbps` EFA / NDR InfiniBand | High gross margin offset by enterprise SLA, compliance & egress bundle | Regulated production inference & synchronous multi-rack training |
| **DePIN & Aggregator Spot / On-Demand** | `$1.15–$3.50/hr` (median `~$1.80–$2.80/hr`) | `$3.10–$4.50+/hr` | Single-node `NVLink` (8x chassis) or commodity Ethernet | Above `~$1.45/hr` @ 100% load; below `~$2.90/hr` @ 50% util leans on sunk capex or emissions | Stateless LLM serving, batch embeddings, synthetic data, 1-node LoRA |
| **8x `H100` Bare-Metal Server Model** | `~$1.45/hr` (100% load) / `~$2.90/hr` (50% util) | Higher chassis capex & liquid cooling | `900 GB/s` intra-node NVLink | `$25k–$35k` GPU (`$250k–$320k` node) / 4 yrs = `~$1.12/hr` hw + `~$0.33/hr` power | Colocated regional Tier-2 facilities & neocloud operators |
| **WAN Sparse Training** (`OpenDiLoCo`) | Aggregated bare-metal / spot nodes | Heterogeneous GPU pools | Public WAN (`100s` inner steps per outer sync) | Trades dense `400–800 Gbps` IB fabric for sparse gradient sync | Geo-distributed fault-tolerant pretraining & research runs |

### Akash Network Telemetry Divergence: Q4 2025 vs. Q1 2026

| Akash Network Metric | Q4 2025 Reported | Q1 2026 Reported | QoQ Trajectory & Structural Driver |
| --- | --- | --- | --- |
| **New Compute Leases** | `34,300` (`+28% QoQ`) | `43,540` (`+27.1% QoQ`) | Sustained developer & batch deployment demand |
| **USD Compute Revenue** | `~$461k` (`-46% QoQ`) | `$253,245` (`-45% QoQ`) | Revenue compressed alongside `AKT` price depreciation (`>$5M` cumulative) |
| **Active GPU Fleet** | `587` total GPUs (`-16% QoQ`) | `~33.7%` avg util (`84` / `334` avg avail GPUs) | High-end silicon exits or idles when spot USD yields lag hardware costs |
| **Settlement Architecture** | Legacy `AKT` lease settlement | `Mainnet 17` BME (Mar 23, 2026) | Shifts pricing/burn mechanics to decouple usage from token volatility |

## Physical & Economic Mechanisms

### 1. Four-Year Server Amortization vs. Spot Market Clearing

Strip away marketing slides and compute supply reduces to capital recovery over silicon obsolescence. An enterprise `8x H100` server costs **$250,000 to $320,000** (`~$25,000–$35,000` per GPU card plus host CPUs, high-speed NICs, NVSwitch backplane, and chassis). Depreciated straight-line over a realistic **4-year (35,040-hour)** commercial life before Blackwell `B200` and next-generation Rubin accelerators compress resale residuals, baseline hardware amortization alone equals roughly **$1.12 per GPU-hour** at 100% continuous utilization (roughly `$39,245` amortized capital per GPU slot across 4 years, before financing cost).

Adding industrial electricity and facility cooling power (~`700W` GPU TDP plus chassis share and PUE) contributes roughly **$0.33 per GPU-hour**, establishing an unsubsidized **~$1.45/hr** breakeven floor at impossible 100% utilization—before rack colocation lease, bandwidth transit, SRE labor, and hardware RMA downtime.

Because unreserved spot marketplaces inevitably experience idle gaps between bursty buyer jobs, real-world [[cluster-utilization|cluster utilization]] changes everything. At **50% utilization**, fixed 4-year hardware depreciation per billed hour doubles from `~$1.12/hr` to `~$2.24/hr`, lifting the effective cost floor toward **~$2.90/hr** once power (`~$0.33/hr` active plus idle draw) and colocation overhead are included. Consequently, when spot quotes sit at the bottom of the `$1.15–$3.50/hr` range (`$1.15–$1.80/hr`), suppliers are not beating AWS through magical software efficiency: they are either liquidating under-monetized regional colocation capacity whose capex is already sunk, bundling bare-metal without enterprise support/SLA guarantees, or relying on protocol [[token-emissions|token emissions]] carrying [[fdv-overhang|FDV overhang]].

### 2. Why Lease Counts Surge While USD Revenue Falls (`Akash` & BME)

Akash Network's consecutive quarters demonstrate why analysts must never use raw lease counts as a proxy for protocol cash flow. Between Q4 2025 and Q1 2026, Akash expanded new leases from **34,300** (`+28% QoQ`) to **43,540** (`+27.1% QoQ`) and crossed **>$5M** in cumulative network revenue. Over the exact same window, however, total GPU count dipped **-16% QoQ** to **587 GPUs** in Q4 2025, while USD compute revenue dropped **-46% QoQ** to **~$461k** in Q4 2025 and another **-45% QoQ** to **$253,245** in Q1 2026 as falling `AKT` prices reduced dollar-denominated settlement value and pushed lower-cost CPU/spot leases ahead of premium GPU spend.

That divergence explains the necessity of **Mainnet 17** ([akash.network/docs](https://akash.network/docs)), activated **March 23, 2026**, which introduced Akash's **Burn-Mint Equilibrium (BME)** model alongside CosmWasm smart contracts and on-chain price oracles. Under BME, measuring true economic sustainability requires tracking the [[depin-utilization|DePIN Revenue-to-Emission Ratio]]: comparing external unsubsidized customer USD burn directly against newly minted operator emissions rather than counting subsidized deployments.

### 3. The Interconnect Wall: `NVLink` / `InfiniBand` vs. `OpenDiLoCo`

Training and inference obey opposite network physics. Distributed synchronous training relies on [[tensor-parallelism|tensor parallelism]] and frequent All-Reduce synchronization where every forward-backward step swaps gigabytes of activations and gradients within microsecond budgets. Inside a hyperscale or neocloud cluster, GPUs communicate across **900 GB/s NVLink** within an 8-GPU chassis and **400–800 Gbps NDR/HDR InfiniBand** across racks. Routing synchronous All-Reduce across public wide-area internet links—subject to tens of milliseconds of latency and jitter—stalls expensive silicon waiting on network packets.

Prime Intellect's **[[opendiloco|OpenDiLoCo]]** ([github.com/PrimeIntellect-ai/OpenDiLoCo](https://github.com/PrimeIntellect-ai/OpenDiLoCo)), scaling DeepMind's Distributed Low-Communication (`DiLoCo`) training architecture, confronts this physical barrier by replacing per-step synchronous communication with hierarchical optimization: isolated worker clusters execute hundreds of local `AdamW` inner steps independently and synchronize sparse `Nesterov`-style outer-step weight deltas infrequently across commodity internet links. While outer-step synchronization trades away synchronous lockstep determinism for geo-distributed fault tolerance, it turns scattered regional GPUs into a technically coherent training architecture—whereas naive "global supercomputer" meshes without `InfiniBand` or `OpenDiLoCo` remain restricted to single-node inference, LoRA fine-tuning, and embarrassingly parallel batch jobs.

For stateless inference inside an `8x H100` or `B200` node, cross-datacenter bandwidth ceases to bind. Professional Tier-2 colocation hosts running pre-cached container weights can clear positive margins at median `$1.80–$2.80/hr` spot/on-demand rates whenever utilization clears 60%–75%—provided buyers pair low prices with [[proof-of-compute|proof of compute]] and [[tee-attestation|TEE remote attestation]] against [[inference-arbitrage|inference routing arbitrage]], settled cleanly via per-request [[http-402|HTTP 402]] stablecoin billing.

## 5-Point DePIN Compute Unit Economics Audit Checklist

1. **Test Spot Quotes Against the `~$1.45/hr` / `~$2.90/hr` Amortization Floor:** Divide advertised GPU hardware capex (`$25k–$35k` `H100` / `$250k–$320k` 8x node) over 4 years (`~$1.12/hr`) plus `~$0.33/hr` power. If a marketplace clears substantially below `~$2.90/hr` at 50% utilization without long-term sunk-capex hosts, inspect whether token subsidies are plugging the cash deficit.
2. **Separate Lease / Job Counts From USD-Denominated Revenue:** Never extrapolate growing lease counts (e.g., Akash `34,300 -> 43,540` leases) into rising protocol cash flow without checking USD-settled revenue (`~$461k -> $253,245`) and stripping out foundation grants or self-dealing test deployments.
3. **Track Active High-Margin GPUs, Not "Registered Nodes":** Verify actual active GPU capacity (such as Akash's `587` Q4 2025 GPU count) and sustained utilization rates rather than vanity historical node installations that quietly unplug once emissions drop.
4. **Match Workload Topology to Interconnect Reality:** Reject any platform pitching synchronous multi-node pretraining over residential or generic WAN fiber without either `400–800 Gbps` NDR/HDR `InfiniBand` + `900 GB/s NVLink` inside single clusters or verified asynchronous outer-step optimization like `OpenDiLoCo`.
5. **Enforce Verifiable Execution on Discounted Inference:** Cheap decentralized inference invites silent weight swapping (`70B -> 8B`). Require cryptographic [[tee-attestation|TEE attestation quotes]] or spot `proof-of-compute` validation before routing production workloads onto `$1.15–$2.80/hr` spot endpoints.

---

**Sources & As-Of (2026-12-22 UTC):**
- [Akash Network Documentation & Mainnet 17 BME Specs](https://akash.network/docs) & [Akash Q1 2026 Report](https://akash.network/blog/akash-network-q1-2026-report) (`Mainnet 17` BME activated Mar 23, 2026; `>$5M` cumulative revenue), alongside Blockworks Research (*State of Akash Q4 2025*, Mar 27, 2026 & *State of Akash Q1 2026*, May 15, 2026, [blockworks.com/research/akash-network-2](https://blockworks.com/research/akash-network-2): Q4 2025 `34,300` new leases `+28% QoQ`, `587` total GPUs `-16% QoQ`, USD revenue `-46% QoQ` to `~$461k`; Q1 2026 `43,540` new leases `+27.1% QoQ`, compute revenue `-45% QoQ` to `$253,245` / rounded `$253,250`, `~33.7%` GPU utilization across `84` avg used / `334` avg available GPUs).
- [GitHub: PrimeIntellect-ai/OpenDiLoCo](https://github.com/PrimeIntellect-ai/OpenDiLoCo) (open-source sparse outer-step distributed training architecture across WAN links vs. `900 GB/s` NVLink and `400–800 Gbps` NDR/HDR InfiniBand).
- Late-2025 to 2026 compute pricing & server capex baselines: AWS/GCP `H100` on-demand list rates (`$6.88–$12.29+/hr`), DePIN/aggregator spot & on-demand `H100` (`$1.15–$3.50/hr`, median `~$1.80–$2.80/hr`) and `B200` (`$3.10–$4.50+/hr`), and 4-year `8x H100` bare-metal server amortization (`$25k–$35k` GPU / `$250k–$320k` node -> `~$1.12/hr` hw + `~$0.33/hr` power = `~$1.45/hr` @ 100% load / `~$2.90/hr` @ 50% utilization).

---

# Report 3: DePIN Power Delivery, GPU Credit & Burn-Mint Reality (`depin-power-delivery-and-compute-credit`)

```yaml
slug: "depin-power-delivery-and-compute-credit"
title: "DePIN Power Delivery, GPU Credit & Burn-Mint Reality: Physical & Capital Bottlenecks"
subtitle: "Why 81% of miner-leased AI gigawatts sit unenergized, how >$1B in GPU-credit ecosystem tokens standardize on CCIP, and what Render's RNP-025 emission cut actually proves"
category: "DePIN & Compute"
readingTime: "13 min read"
publishedAt: "2026-12-22"
keyTakeaways: ["Listed Bitcoin miners pivoting to AI/HPC have signed $100B+ in multi-year leases covering ~6.4 GW of power, yet only ~1.2 GW (~19%) is energized as of mid-Dec 2026—leaving ~81% facing 2027–2028 buildout and grid-queue delays.","Four Pillars H1 2026 revenue tracking splits the sector: Core Scientific, Ionic Digital, and TeraWulf (270 MW active post-Dec 16 CB-4) derive >50% of revenue from AI/compute, whereas MARA, CleanSpark, HIVE (>90%), and Bitdeer (~93%) remain anchored to Bitcoin mining.","USD.AI is migrating >$1B across USDai, sUSDai, and CHIP from LayerZero onto Chainlink CCIP atop $601M+ in SPV/UCC-1 GPU loans, while Render's RNP-025 trims Year-4 issuance to 4.56M RENDER—still routing 74% to Ops and Grants rather than nodes."]
metrics: [{"label":"Miner AI Power Energized","value":"~1.2 GW","delta":"19% of ~6.4 GW · Mid-Dec"},{"label":"TeraWulf Active AI Load","value":"270 MW","delta":"+168 MW CB-4 (Dec 16)"},{"label":"USD.AI Assets on CCIP","value":"$1B+","delta":"5 Chains · $601M+ Loans"},{"label":"Render Year-4 Emissions","value":"4.56M/yr","delta":"-22.7% via RNP-025"}]
```

## Non-Consensus Thesis: The Energized Megawatt Gap (`~6.4 GW` Leased vs. `~1.2 GW` Billing)

The dominant infrastructure narrative in late 2026 frames legacy Bitcoin miners as turnkey power landlords for artificial intelligence. Because U.S. utility [[grid-interconnection-queue|grid interconnection queue]] timelines routinely stretch four to five years for high-voltage substations, hyperscalers and neocloud tenants rushed to sign over **$100 billion** in multi-year lease backlogs spanning roughly **6.4 gigawatts (`~6,441 MW`)** of critical IT load across publicly traded miners including Core Scientific, Applied Digital, TeraWulf, Cipher, Hut 8, Riot Platforms, CleanSpark, and Galaxy.

Strip away headline press releases, however, and physical energization lags sharply behind signed paper. As of mid-December 2026, roughly **1.2 gigawatts (`~1,213 MW`)**—just **19%** of the contracted miner AI footprint—has been constructed, energized, and handed over for tenant billing. The remaining **81%** (`~5.2 GW`) sits unenergized in phased engineering schedules pushed into 2027 and 2028. Leasing land with preliminary utility rights is fundamentally different from delivering liquid-cooled AI halls ready for live silicon.

Texas illustrates how severely paper backlogs outran real electrons. [ERCOT's](https://www.ercot.com) large-load queue (75 MW and above) swelled toward **474 GW**—more than five times the grid's all-time peak load (`~91 GW`)—with roughly 90% tied to data centers and repurposed mining sites.

After launching its **Batch Zero** cluster reform in June 2026 and ordering an August 2026 verification freeze halting energization for unverified large loads, ERCOT published its *Batch Zero Eligibility Verification and Audit Report* on **December 10, 2026**. Of the `~191 GW` audited inside Batch Zero, ERCOT cleared **344 projects (`~180 GW`)** to advance into formal study while disqualifying **18 projects (`~11.2 GW`)** lacking verified site control, long-lead equipment commitments, or financial security—alongside broader screening showing roughly two-thirds of planned facilities lacked binding end-use customers.

Funded construction milestones separate deliverable steel from queue speculation. On **December 16, 2026**, [TeraWulf](https://www.terawulf.com) completed commercial delivery of **CB-4** at its Lake Mariner campus in New York: four 42 MW liquid-cooled halls totaling **168 MW**, built vertically in under 12 months within its **$8M–$10M per critical IT MW** budget.

All four halls now bill for Anthropic workloads leased via Fluidstack, bringing active Google credit support at Lake Mariner to **~$1.8 billion** (within a **$3.2 billion** total committed backstop including CB-5). That handover lifts TeraWulf's active AI revenue footprint—including Core42 capacity—to **270 MW** and annualized lease run-rate revenue near `$500M` ahead of CB-5's targeted **~168 MW** Q1 2027 delivery, which is projected to expand total campus capacity to **438 MW**. Only after substations clear interconnection audits and liquid-cooled racks accept live load can physical [[cluster-utilization|cluster utilization]] actually commence.

## The H1 2026 Revenue Split: AI Landlords vs. Pure-Play Hashers

Financial statements reinforce the physical gap between delivered megawatts and slide-deck pipelines. Sector research from **Four Pillars** auditing H1 2026 revenue mix across listed Bitcoin miners documents a sharp operational split:

* **AI/HPC Majority Operators (`>50%` Non-Mining Revenue):** **Core Scientific**, **Ionic Digital**, and **TeraWulf** crossed the threshold where colocation and AI hosting generated more than half of total corporate revenue. TeraWulf's HPC lease share reached roughly **71%** in Q2 2026 and **83%** in Q3 2026 even before December's CB-4 energization added 168 MW of active capacity.
* **Pure-Play Bitcoin Hashers (`>90%` BTC Revenue):** By contrast, **MARA**, **CleanSpark**, and **HIVE** still derived **over 90%** of H1 2026 revenue directly from proprietary Bitcoin mining, while **Bitdeer** generated roughly **92.9%** (`~93%`) of combined H1 2026 income from self-mining and mining-hosting operations despite promoting AI cloud initiatives.

Engineering economics explain why conversion takes years rather than quarters. An air-cooled SHA-256 warehouse relies on high-airflow exhaust sheds, tolerates interruptible demand-response curtailment, and spends minimally on interior redundancy. A Tier-3 liquid-cooled AI facility demands **$8M to $10M+ per megawatt** in closed-loop coolant distribution, dual-feed medium-voltage switchgear, backup generation, and dense optical spine cabling to keep uninterruptible training or inference clusters online. When equity dilution grows expensive against 2027–2028 delivery schedules, mid-market operators turn to specialized on-chain debt facilities to fund hardware procurement.

## On-Chain GPU Credit Plumbing: CCIP Consolidation vs. Silicon Depreciation

Where equity markets discount unenergized promises, [[gpu-collateralized-credit|GPU-collateralized credit]] has scaled by importing institutional asset-backed lending structures onto stablecoin rails. [USD.AI](https://usd.ai) has originated **over $601 million** in GPU-backed loans for neocloud and mid-market compute operators while surpassing **$1 billion** in cross-chain asset value across its ecosystem tokens (`USDai`, `sUSDai`, and `CHIP`).

The protocol's legal plumbing reflects hard lessons from early crypto-RWA experiments. USD.AI **phased out CALIBER**—its initial mechanism treating ERC-721 NFTs directly as legal electronic documents of title—in favor of traditional commercial enforceability. Borrowers put up `~20%–30%` initial equity (capping facilities up to **80% LTV**), and debt amortizes across compressed **three- to five-year** schedules so principal repayment outpaces NVIDIA hardware depreciation.

Each financed cluster resides inside a **bankruptcy-remote Delaware SPV** holding physical GPUs, customer offtake contracts, data center lien waivers, and controlled revenue accounts, perfected via **UCC-1** first-priority financing statements. Institutional escrow agent **Wilmington Trust** holds proceeds in segregated accounts and releases capital to OEMs only after delivery and rack verification complete, leaving on-chain Loan NFTs purely as audit records.

For depositors, `USDai` remains backed 1:1 by cash equivalents such as PYUSD (`~$65.2M` circulating on Arbitrum with zero direct GPU loan exposure). Staked `sUSDai`—subject to a 30-day FIFO unstaking cycle—absorbs borrower interest from **~$369M+** in DeFiLlama-tracked active Arbitrum loans (`~$417M` Arbitrum `sUSDai` TVL), targeting a `7.00%` net baseline via its `CHIP` hurdle rate and tracking roughly **7.35%** DeFiLlama average supply APY.

Scaling liquidity across chains introduced a single-vendor architectural tradeoff. On **December 18, 2026**, USD.AI announced it is deprecating **LayerZero** to standardize **>$1 billion** in `USDai`, `sUSDai`, and `CHIP` exclusively onto **Chainlink CCIP** via the Cross-Chain Token (`CCT`) standard. Extending canonical CCT rails beyond USD.AI's core Arbitrum lending hub across **Arc, Base, Ethereum, Plasma, and Solana**, the late-December rollout pairs at least 16 independent node operators per lane with issuer rate limits. Because USD.AI already relies on Chainlink Data Feeds and Data Streams to mark collateral health factors, unifying cross-chain transport under the same provider eliminates bridge fragmentation—while introducing an [[oracle-bridge-monoculture|oracle-bridge monoculture]]: collateral valuation and five-chain [[stablecoin-settlement|stablecoin settlement]] now share one security perimeter.

## Deflation by Diet vs. Demand: Auditing Render's RNP-025 Test

Token-coordinated [[depin|DePIN]] compute networks confront a separate capital test: whether tightening programmatic [[token-emissions|token emissions]] can engineer net deflation without surging external cash demand. **Render Network (`RENDER`)**—trading near `$1.06–$1.08` (`~$580M–$600M` market cap and `~$685M–$695M` max-supply FDV on December 21, 2026, vs. earlier total-minted-supply FDV benchmarks)—began its clearest live stress test of [[burn-mint-equilibrium|Burn-Mint Equilibrium (BME)]] on **December 20, 2026**.

Approved on **December 8, 2026** (`~1.8M` `RENDER` "Yes" vs. `679` "No" in [Render Network governance](https://github.com/rendernetwork/RNPs)), **RNP-025** governs Render's Year-4 emissions window from **December 20, 2026 through December 19, 2027**. The budget cuts scheduled annual issuance by **~22.7%** from **5.90 million RENDER** in Year 3 to **4.56 million RENDER** (`~380,000` tokens/month) in Year 4, while splitting those 4.56M tokens across three buckets:

* **~26% (`1.19M RENDER`):** Node-operator rewards across rendering, **Dispersed** AI compute, and **Salad** subnets (alongside a 20% reward increase for node availability and job payouts).
* **~34% (`1.54M RENDER`):** Ecosystem growth, artist incentives, AI compute grants, and conferences including RenderCon.
* **~40% (`1.83M RENDER`):** Foundation operations, R&D, and core network development—plus a separate authorization allowing up to **0.9 million RENDER** from treasury reserves for immersive VR gallery grants.

Evaluating RNP-025 through the [[depin-utilization|DePIN Revenue-to-Emission Ratio]]—strictly distinct from physical rack [[cluster-utilization|cluster utilization]]—exposes the limits of supply-side austerity. Under BME, external customer fees paid in fiat/USD equivalents burn `RENDER` permanently on-chain against the fixed monthly mint schedule. Tracked 2026 telemetry (`~1.69M` YTD burns inclusive of grant- and escrow-funded burns, alongside mid-2026 monthly snapshots near `~105k` tokens against `~492k/month` Year-3 issuance) shows unsubsidized organic customer burn still covers roughly one-fifth or less of emissions.

Stepping Year-4 issuance down to `~380k/month` narrows the net-inflation gap as December 20's new regime heads toward December 31 settlement prints. Yet **74%** of Year-4 emissions (`3.37M` of `4.56M` tokens) still fund Foundation operations and grants rather than direct compute suppliers, and `0.9M` in VR treasury outlays remain discretionary. Cutting supply slows dilution; only tripling unsubsidized customer job burns actually crosses into net BME deflation.

## Same-Baseline Capital-Stack Matrix: Power Landlords, GPU Credit & BME Compute

| Stack Layer & Entities | Dec 2026 Verified Scale | Plumbing & Bottleneck | Settlement & Collateral | Binding Failure Mode |
| --- | --- | --- | --- | --- |
| **Delivered Grid Landlords** (TeraWulf CB-4, Core Scientific) | `270 MW` active at TeraWulf (`+168 MW` Dec 16); `>50%` AI/HPC rev | Tier-3 liquid-cooled halls (`$8M–$10M/MW`) & substation delivery | 10–12 yr AI neocloud/lab leases + `~$1.8B` active (`$3.2B` total) Google backstop | Construction capex overruns or tenant credit shifts |
| **Queue-Heavy Pivot Miners** (ERCOT Backlog, MARA, Bitdeer) | `~6.4 GW` leased vs. `~1.2 GW` (`~19%`) live; `>90%` BTC (`~93%` Bitdeer) | 4–5 yr grid queues & ERCOT Batch Zero audits (`11.2 GW` cut) | Public equity dilution & spot Bitcoin mining treasury cash flow | Multi-year energization delays stranding unbuilt power claims |
| **On-Chain GPU Credit** (USD.AI, sUSDai, CHIP) | `>$1B` in `USDai`, `sUSDai` & `CHIP`; `$601M+` loans (`~7.35%` APY) | Neocloud silicon capex vs. 3–5 yr loans & GPU depreciation | Delaware SPV, UCC-1, Wilmington Trust (`<=80%` LTV, 30d FIFO) + CCIP | Correlated GPU markdowns & oracle-bridge monoculture |
| **BME Compute DePIN** (Render Network RNP-025) | `4.56M/yr` Yr-4 cap (`-22.7%`); `~1.69M` YTD burns (incl. grants); `~$580M–$600M` MCap | Commercial job burn velocity vs. `~380k/mo` scheduled minting | Programmatic BME burns (`26%` nodes / `34%` grants / `40%` Ops + `0.9M` VR) | Foundation & grant spend outlasting commercial burns |

## 5-Point Capital-Stack Audit Checklist

Before underwriting listed miner AI pivots, GPU-backed private credit protocols, or Burn-Mint DePIN compute tokens, run five falsifiable diligence checks:

1. **Separate Energized IT Load From Utility Queue Paper:** Do not value preliminary land options or non-binding `GW` announcements as live capacity (`~6.4 GW` leased vs. `~1.2 GW` / `~19%` energized). Verify transformer delivery schedules, `Batch Zero`-style site control clearances, `$8M–$10M/MW` construction financing, and commercial tenant handover milestones like TeraWulf's `168 MW` CB-4 commissioning.
2. **Audit Corporate Revenue Mix in Quarterly Filings:** Cross-check narrative pivots against audited GAAP segment splits. Operators deriving `>50%` of revenue from AI/HPC colocation (`Core Scientific`, `Ionic Digital`, `TeraWulf`) carry fundamentally different cash-flow risk than hashers still pulling `>90%` (`MARA`, `CleanSpark`, `HIVE`) to `~92.9%` (`Bitdeer`) from Bitcoin mining.
3. **Inspect Off-Chain Legal Perfection & Hardware Amortization Curves:** In on-chain GPU debt stacks, verify that on-chain tokens are mere audit ledgers atop bankruptcy-remote Delaware SPVs, perfected `UCC-1` liens, data-center landlord waivers, and independent escrow (`Wilmington Trust`) rather than unperfected NFT-title claims (`CALIBER`). Confirm 3–5 year loan amortization outpaces NVIDIA secondary residual compression near `<=80%` LTV, and stress-test 30-day FIFO unstaking queues.
4. **Map Single-Vendor Oracle and Cross-Chain Bridge Monocultures:** Trace whether collateral health pricing and multi-chain canonical token transport depend on one vendor perimeter (such as USD.AI consolidating `>$1B` across five chains onto Chainlink CCIP/Data Feeds). Verify node-operator quorum thresholds (`16+` nodes/lane), rate limits, and liquidation freeze fallbacks during oracle lag.
5. **Compute Net Unsubsidized BME Coverage (`DePIN Revenue-to-Emission Ratio`):** Strip grant-funded and treasury-escrow burns out of headline YTD burn metrics (`~1.69M` YTD vs. `~380k/mo` Year-4 cap under `RNP-025`). Measure how much issuance funds Foundation operations and discretionary grants (`74%` plus `0.9M` VR reserves) vs. direct compute suppliers (`26%`), and require unsubsidized external customer burns to match or exceed monthly emissions before underwriting structural deflation.

---

**Sources & As-Of (2026-12-22 UTC):**
- Listed miner AI lease totals (`$100B+`, `~6.4 GW` / `6,441 MW` leased vs. `~1.2 GW` / `1,213 MW` energized = `~19%` live / `~81%` unenergized), [ERCOT](https://www.ercot.com) *Batch Zero Eligibility Verification and Audit Report* (Dec 10, 2026: `~474 GW` queue, `~191 GW` audited, `344` cleared / `~180 GW`, `18` disqualified / `~11.2 GW`), [TeraWulf](https://www.terawulf.com) Lake Mariner CB-4 commercial completion (Dec 16, 2026: `168 MW` CB-4, `270 MW` active IT load, `$8M–$10M/MW`, `~$1.8B` active / `$3.2B` total Google credit backstop, `438 MW` total campus Q1 2027 target upon `~168 MW` CB-5 delivery), and Four Pillars H1 2026 miner revenue breakdown (`Core Scientific`, `Ionic Digital`, `TeraWulf` `>50%` AI/HPC vs. `MARA`, `CleanSpark`, `HIVE` `>90%` and `Bitdeer` `~92.9%` BTC).
- [USD.AI](https://usd.ai) Chainlink CCIP/CCT migration announcement (Dec 18, 2026: `>$1B` across `USDai`/`sUSDai`/`CHIP` on `Arc`, `Base`, `Ethereum`, `Plasma`, `Solana`, `$601M+` GPU loans, `<=80%` LTV, 3–5 yr amortization, Delaware SPV + UCC-1 + Wilmington Trust escrow replacing CALIBER) and DeFiLlama Arbitrum metrics (`~$65.2M` USDai supply, `~$369M+` active loans, `~$417M` sUSDai TVL, `~7.35%` average APY).
- [Render Network RNPs (`RNP-025`)](https://github.com/rendernetwork/RNPs) governance vote (Dec 8, 2026; active Dec 20, 2026 – Dec 19, 2027: `5.90M -> 4.56M` Year-4 emissions, `26% / 34% / 40%` split, `+20%` node reward boost across rendering/Dispersed/Salad, `0.9M` VR gallery reserve) and Dec 21, 2026 market/burn benchmarks (`RENDER ~$1.06–$1.08`, `~$580M–$600M` MCap, `~$685M–$695M` max-supply FDV, `~1.69M` 2026 YTD tracked burns inclusive of grant-funded burns).

---

# Report 4: Post-Quantum Cryptography Reality (`post-quantum-cryptography-reality-check`)

```yaml
slug: "post-quantum-cryptography-reality-check"
title: "Post-Quantum Panic vs. Lattice Math Reality"
subtitle: "Separating NSA math warnings, UTXO custody hygiene, and Dubai 'Blockchain 3.0' token pitches from real ML-DSA migration engineering and Falcon-512 prototypes"
category: "Post-Quantum Security"
readingTime: "13 min read"
publishedAt: "2026-12-22"
keyTakeaways: ["Pantera Capital counts 0 production ECC breaks in Dec 2026; Bitcoin's ~$59k to $41k–$45k slide and Citigroup's Dec 17 zero-net 2027 ETF forecast conflate AI exploit tools with distant fault-tolerant quantum hardware.","Chainalysis (Dec 11) tracked $30B+ (610,000+ txs) exiting exposed-pubkey BTC—trimming at-risk supply from 35.9% to 33.0%—with just 3.0% of ~$1B in 10yr+ dormant coins hitting CEXs while 5 entities rotated 604,431 BTC (Galaxy).","NIST FIPS 204/205 impose a 38x–123x signature tax over 64B ECC (ML-DSA-44: 2,420B; SLH-DSA-SHA2-128s: 7,856B; draft Falcon-512: 666B / 10.4x)—clearly separating Anza's private Agave Falcon-512 prototype (18,000+ TPS) from Solana's February 2027 mainnet ML-DSA-44 upgrade (SIMD-0742/0759/0772)."]
metrics: [{"label":"Confirmed ECC Breaks","value":"0","delta":"Pantera Dec 2026 Review"},{"label":"10yr+ Dormant to CEX","value":"3.0%","delta":"Of ~$1B · Chainalysis"},{"label":"Exposed-Pubkey BTC","value":"33.0%","delta":"From 35.9% · $30B+ Moved"},{"label":"Agave PQ Prototype","value":"18,000+","delta":"Falcon-512 · Feb '27 ML-DSA-44"}]
```

## Non-Consensus Thesis: Three Threat Horizons and the Market's Temporal Conflation

On December 2, 2026, the U.S. National Security Agency (NSA)—joined by CISA and the Office of the National Cyber Director—issued Advisory PP-26-4956, urging operators of National Security Systems to accelerate post-quantum adoption ahead of the January 1, 2027 CNSA 2.0 federal acquisition gate. Prompted in part by private briefings from frontier AI labs on theoretical algebraic shortcuts, the warning gained fresh momentum from a parallel consortium notice signed by Amazon, Anthropic, Apple, Cloudflare, Google, Meta, Microsoft, OpenAI, and Oracle.

Markets treated the advisory as an imminent protocol breach. Bitcoin slid from roughly `$59,000` toward a brief sub-`$41,000` low and the mid-`$44,000` range by December 17–18. In a December 17 note circulated December 17–18, Citigroup analyst Alex Saunders cited quantum and dormant-wallet anxiety while slashing Citi's 2027 crypto ETF forecast to zero net inflows alongside a `$72,597` twelve-month Bitcoin target.

Traders reacted as if a classical elliptic-curve zero-day had already landed on mainnet. In its December 2026 investor review (*"AI Acceleration, Blockchain Adaptation"*), Pantera Capital counted **0** confirmed production breaks of `secp256k1`, `Ed25519`, or `P-256`—echoing the federal agencies' explicit caveat that recent AI mathematical discoveries *"do not present an immediate and widespread threat."* Pantera divides cryptographic risk into three horizons that markets routinely collapse into one panic candle:

1. **AI-Accelerated Software Exploits (Immediate):** Automated bug discovery targeting implementation errors, smart-contract reentrancy, and bridge logic flaws—posing zero threat to elliptic-curve hardness itself.
2. **AI-Accelerated Mathematical Research (Medium-Term):** Machine-assisted theorem proving and reduction shortcuts. Late-2026 lab findings nudged risk models enough for browser and federal CAs to shorten migration timelines, yet left 256-bit elliptic curves intact.
3. **Fault-Tolerant Quantum Hardware ("Q-Day" / Long-Term):** Scalable machines running Shor's algorithm to solve discrete logarithms in polynomial time—a multi-year engineering climb rather than a weekend software exploit.

As Circle CEO Jeremy Allaire argued on December 20—calling open crypto networks *"the strongest defensive networks available to the global financial system in the age of post-AI mathematics and cryptography"*—well-engineered blockchains offer stronger [[cryptographic-agility|cryptographic agility]] than opaque banking mainframes. Five days earlier, on December 15, Swissquote and custodian Taurus (`Taurus-PROTECT`) proved that agility in production: settling live USDC across Circle's `Arc` Layer-1 using [NIST FIPS 205](https://csrc.nist.gov/pubs/fips/205/final) `SLH-DSA-SHA2-128s` keys stored in Thales FIPS-certified HSMs (bypassing MPC, which remains experimental for hash signatures) and verified through [[erc-4337|ERC-4337]] smart accounts.

## Bitcoin UTXO Forensics and "Satoshi's Armor"

Most quantum panic misunderstands how Bitcoin addresses actually expose keys. An unspent Native SegWit (`bc1q...` `P2WPKH`) or legacy `P2PKH` (`1...`) output never places its raw `secp256k1` public key on-chain; the script locks funds behind a `HASH160` (`RIPEMD-160(SHA-256(pubkey))`) commitment, hiding the elliptic-curve point until the holder signs a spend. Vulnerability concentrates in [[exposed-pubkey-utxo|exposed-pubkey UTXOs]]: early Pay-to-Public-Key (`P2PK`) coinbases, reused addresses whose first spend leaked the public key permanently into block history, and Taproot (`P2TR`) outputs committing a tweaked x-only key directly in the `scriptPubKey`.

Between December 3 and December 11, 2026, on-chain forensics showed big capital executing quiet custody hygiene rather than capitulation. Chainalysis's December 11 telemetry tracked over `$30 billion` in Bitcoin moving across more than `610,000` transactions in roughly one week, cutting the share of BTC in exposed-pubkey addresses from **35.9% to 33.0%**. Nearly `$1 billion` in coins dormant for ten years or longer also moved—yet only **3.0%** of those traced flows hit centralized exchanges, with the rest sweeping into fresh non-custodial wallets (broader 7+ year cohort tracking by Kairos Research similarly saw `~90%+` stay off exchanges).

Separately, Galaxy Research (Alex Thorn) tracked five major entities rotating **604,431 BTC**—more than `3%` of circulating supply—into unexposed cold storage between December 2 and December 10: Binance (`340,525 BTC`), Upbit (`200,940 BTC`), River (`32,232 BTC`), Boerse Stuttgart Digital (`10,884 BTC`), and one 2009–2010 early miner (`19,850+ BTC`).

On December 20, MicroStrategy executive chairman Michael Saylor framed Bitcoin's earliest dormant coins—roughly **1.1 million BTC** (`~$50 billion`) spread across **21,954** Patoshi public keys—as [[satoshis-armor|Satoshi's Armor]]: a standing 18-year cryptographic canary. Audited strictly as classical mathematics, breaking a single `secp256k1` key via Pollard's rho requires `2^128` (`~3.4 × 10^38`) curve operations. Under Saylor's classical hardware model, a `100 MW` facility packing `250,000` top-tier GPUs at `2.5 quadrillion` operations per second would spend roughly **4 quadrillion years** cracking one key.

Critics rightly stress the asymptotic caveat: fault-tolerant quantum computers running Shor's algorithm bypass Pollard's rho altogether. Optional migration tooling therefore belongs on Bitcoin's roadmap—without confiscatory hard forks driven by market hysteria.

## Lattice and Hash Signatures: The Cryptographic Bandwidth Tax

Switching blockchains off elliptic curves is no drop-in library swap; finalized [NIST FIPS 204](https://csrc.nist.gov/pubs/fips/204/final) and [NIST FIPS 205](https://csrc.nist.gov/pubs/fips/205/final) post-quantum standards impose a **38x to 123x** signature payload penalty on blockspace, memory pools, and fee weights (while draft NTRU-lattice `Falcon-512` trims overhead to **10.4x**). Classical `secp256k1` and `Ed25519` verify inside `64 bytes`. Post-quantum alternatives trade byte density for mathematical conservatism: module-lattice `ML-DSA` runs fast yet inflates keys and signatures dozens of times over; `Falcon-512` shrinks wire payloads to `666 bytes` padded at the cost of tricky floating-point Gaussian sampling; and stateless hash trees (`SLH-DSA`) shed algebraic assumptions altogether by pushing signatures past `7.8 kilobytes`.

| Scheme & Spec | Pubkey | Signature | Math Basis | vs. 64B Baseline | Deployment Fit |
| --- | --- | --- | --- | --- | --- |
| `secp256k1` (ECDSA / Schnorr) | `33 B` / `32 B` | `64 B` (up to `72 B` DER) | Elliptic Curve (ECDLP) | `1.0x` | Legacy Bitcoin, EVM EOAs |
| `Ed25519` (EdDSA) | `32 B` | `64 B` | Twisted Edwards Curve | `1.0x` | Solana, Substrate, SSH/TLS |
| [[ml-dsa-44|ML-DSA-44]] ([FIPS 204](https://csrc.nist.gov/pubs/fips/204/final)) | `1,312 B` | `2,420 B` | Module Lattice (MLWE, Cat 2) | `37.8x` (`~38x`) | Bittensor validators, Solana Feb 2027 `SIMD-0759`/`0772` |
| `ML-DSA-65` ([FIPS 204](https://csrc.nist.gov/pubs/fips/204/final)) | `1,952 B` | `3,309 B` | Module Lattice (MLWE, Cat 3) | `51.7x` (`~52x`) | Bittensor opt-in user wallets |
| `Falcon-512` (draft FIPS 206) | `897 B` | `666 B` (padded) | NTRU Lattice | `10.4x` (`~10x`) | Anza private `Agave` prototype, Squads, TAO |
| `SLH-DSA-SHA2-128s` ([FIPS 205](https://csrc.nist.gov/pubs/fips/205/final)) | `32 B` | `7,856 B` | Stateless SHA-256 Hash | `122.8x` (`~123x`) | Circle `Arc` + Swissquote/Taurus HSMs |
| `SHRINCS` (`BIP 363` Hybrid) | `48 B` | `548–4,615 B` stateful; `5,777 B` stateless | SHA-256 (XMSS + SLH-DSA) | `8.6x–90.3x` | Bitcoin `BIP 360` Waystone (`P2MR`) |

The blockspace arithmetic is unforgiving. Every `ML-DSA-44` signature consumes `37.8` times the witness space of `Ed25519`, while Circle's `SLH-DSA-SHA2-128s` transfer consumed `122.8` times the space of standard ECDSA. Protocols promising "instant zero-overhead quantum immunity" have either skipped witness propagation benchmarks across global validators or pushed signature verification off-chain.

## Consensus Plumbing vs. "Blockchain 3.0" Marketing

Late-2026 engineering separates sharply into live consensus upgrades, distinct prototype vs. mainnet tracks, and glossy conference launches. **Bittensor** shipped mainnet validator protection on December 17, 2026, starting at block `9,745,086` (`22:11 UTC`) and rotating all `20` Aura block-production and GRANDPA finality seats to `1,312`-byte `ML-DSA-44` keys by block `9,745,231`.

Built atop `pallet-pq-keys`—introduced in runtime `v500`, synced via `v501`, hardened in `v502`, and followed by December updates through `v508` covering lending and pool mechanics—Bittensor kept standard user migration optional. Holders can adopt `ML-DSA-65`, `Falcon-512`, `Falcon-1024`, rotating hashed accounts, or fee-free `migrate_with_proof` RISC Zero local ZK proofs in Wasm to preserve SS58 and H160 addresses, while PQ-bound governance retains a reversible [[post-quantum-kill-switch|post-quantum kill switch]] (`EcFrozen`) to halt legacy elliptic-curve value transfers if a real exploit emerges.

**Solana** illustrates why analysts must carefully distinguish research benchmarks from mainnet upgrade primitives rather than conflating the two:

- **Private Research Cluster (`Agave` `Falcon-512` Prototype):** Anza's private `Agave` post-quantum prototype cluster sustained **18,000–18,500 TPS** across over `26 million` transfers using compact `Falcon-512` (`666 B` padded, draft `FIPS 206`) signatures for gossip and transactions, hash-based XMSS-style `Ax` consensus votes, and `ML-KEM` validator links—demonstrating high-throughput feasibility in a controlled cluster while **Squads** already brought `Falcon-512` and `ML-DSA-44` verification live at the smart-account program layer.
- **Public Mainnet Roadmap (`February 2027` `ML-DSA-44` via `SIMD-0742` / `0759` / `0772`):** Rather than waiting on unfinalized `FIPS 206` (`Falcon-512`) standardization or shipping complex floating-point Gaussian signing across heterogeneous clients, Solana core developers standardized the **February 2027** public asset and finality readiness track—pulled forward from an earlier March 31, 2027 ecosystem target—on finalized NIST `FIPS 204` **ML-DSA-44** (`1,312 B` pubkey, `2,420 B` signature, `37.8x` overhead). Three [Solana Improvement Documents](https://github.com/solana-foundation/solana-improvement-documents) implement the sequence ahead of late-2027 `Quantumglow` full consensus migration: `SIMD-0742` (doubling v1 transaction packet limits from `4 KB` to `8 KB` in January 2027 before a planned `12 KB` expansion in February), `SIMD-0759` (v2 transactions enabling native `ML-DSA-44` signers and fee payers), and `SIMD-0772` (adding `ML-DSA-44` finality votes to Alpenglow against rollback).

Both roadmaps contrast with Bitcoin Core's conservative soft-fork drafts in [bitcoin/bips](https://github.com/bitcoin/bips) (`BIP 360` Waystone `P2MR` eliminating key-path exposure alongside `BIP 363` `SHRINCS`). And all three stand apart from December 17's invitation-only *"Quantum Shift: Blockchain 3.0"* showcase in Dubai, where `DeAI TPA` pitched its `TPAI Chain`—combining distributed GPUs, NIST PQ signatures, and a master Bitcoin-shielding wallet—without public TPS benchmarks or peer-reviewed cryptanalysis.

| Protocol | PQ Primitive | Status (Dec 2026) | Rollout Target | Core Tradeoff |
| --- | --- | --- | --- | --- |
| **Bitcoin Core** (`BIP 360` / `BIP 363`) | `P2MR` + `SHRINCS` (`548–5,777 B`) | Draft BIPs (soft fork needed) | Multi-year debate | Avoids lattice risk via SHA-256; stateful tree needs backup or `5.7 KB` fallback |
| **Bittensor** (`TAO`) | `ML-DSA-44` (val); `ML-DSA-65`/`Falcon` (users) | Live Dec 17 (`block 9,745,086`) | Consensus live; opt-in users | `EcFrozen` brake protects legacy holders; root holds emergency freeze power |
| **Solana Research** (Private `Agave`) | `Falcon-512` (`666 B`) + `Ax` + `ML-KEM` | Closed prototype (`18,000–18,500 TPS`, 26M+ txs) | Research validation; Squads live | High TPS with `10.4x` sigs, yet relies on draft `FIPS 206` Gaussian sampling |
| **Solana Mainnet** (`SIMD-0742/0759/0772`) | `ML-DSA-44` (`2,420 B` / `FIPS 204`) | Queued (`4 KB -> 8 KB -> 12 KB` packets) | Feb 2027 (prior to `Quantumglow` late 2027) | Adopts finalized `FIPS 204` standard at `37.8x` signature size ahead of full cutover |
| **Circle `Arc`** | `SLH-DSA-SHA2-128s` (`7,856 B`) + [[account-abstraction|account abstraction]] | Live Dec 15, 2026 USDC tx | Mar 31, 2027 Circle readiness | Thales HSMs + `ERC-4337` bypass MPC gaps; `123x` sig adds gas/calldata drag |
| **DeAI TPA** (`TPAI Chain` Dubai) | Unverified "NIST PQ" + GPU pool | Dec 17 invite-only Dubai demo | Unspecified / unverified | Zero public TPS telemetry or audits; classic AI+PQC narrative bundle |

## The Skeptic's 5-Point PQC Pitch Audit

Before allocating capital to any "quantum-proof Blockchain 3.0" token pitch promising to rescue Bitcoin while printing AI yields, run five forensic checks:

1. **Demand Reproducible Public Benchmarks & Match Prototypes to Mainnet Primitives:** Real post-quantum stacks publish exact algorithm parameters (`ML-DSA-44`, `Falcon-512`, `SLH-DSA-128s`), byte sizes, and verification latency—and explicitly separate closed prototypes (Anza's `18,000+ TPS` `Falcon-512` `Agave` cluster) from public mainnet standards (`SIMD-0742`/`0759`/`0772` `ML-DSA-44`). If a deck says only *"NIST-compliant quantum-safe AI L1"* without cycle counts, you are buying marketing copy.
2. **Audit MPC and Hardware Wallet Reality:** Institutional custody still struggles with threshold MPC for `ML-DSA` and `SLH-DSA`; even Taurus and Swissquote fell back to Thales FIPS HSMs on Circle `Arc`. Any startup claiming "seamless hardware-wallet PQ MPC at launch" needs verifiable cryptography specs.
3. **Trace Value Accrual Beyond Token Emissions:** Adding post-quantum signatures does not create fee demand. When projects bundle quantum security with decentralized GPU pitches, check whether revenue pays hardware bills or merely disguises inflationary [[token-emissions|token emissions]] searching for [[exit-liquidity|exit liquidity]].
4. **Inspect Emergency Freeze Authority:** Upgrades like Bittensor's `EcFrozen` brake show how quickly emergency switches concentrate power. Verify whether root pause keys are multisig-constrained, timelocked, and PQ-bound—or pure [[governance-theater|governance theater]].
5. **Check Custody Before Buying Insurance Tokens:** Bitcoin holders holding exposed public keys do not need a wrapped "quantum-shielded" bridge token introducing counterparty risk. Sweeping reused or `P2PK` UTXOs to fresh `HASH160` SegWit addresses eliminates 99% of near-term paranoia for one transaction fee.

---

**Sources & As-Of (2026-12-22 UTC):**
- [NIST FIPS 204 — Module-Lattice-Based Digital Signature Standard (ML-DSA)](https://csrc.nist.gov/pubs/fips/204/final) (`ML-DSA-44` `1,312 B` pubkey / `2,420 B` sig; `ML-DSA-65` `1,952 B` / `3,309 B`) and [NIST FIPS 205 — Stateless Hash-Based Digital Signature Standard (SLH-DSA)](https://csrc.nist.gov/pubs/fips/205/final) (`SLH-DSA-SHA2-128s` `32 B` pubkey / `7,856 B` sig), alongside draft `Falcon-512` (`897 B` / `666 B` padded) and [bitcoin/bips](https://github.com/bitcoin/bips) drafts `BIP 360` (`P2MR`) and `BIP 363` (`SHRINCS` `48 B` pubkey, `548–4,615 B` stateful / `5,777 B` stateless).
- [Solana Improvement Documents (`SIMD-0742` / `0759` / `0772`)](https://github.com/solana-foundation/solana-improvement-documents) (Feb 2027 `ML-DSA-44` v2 transactions & Alpenglow finality ahead of late-2027 `Quantumglow`, distinct from Anza's private `Agave` `Falcon-512` `18,000–18,500 TPS` cluster across 26M+ transfers).
- NSA/CISA/ONCD Advisory PP-26-4956 (Dec 2, 2026) and CNSA 2.0 Jan 1, 2027 gate; Pantera Capital Dec 2026 review (`0` confirmed ECC breaks); Citigroup Dec 17, 2026 analyst note (`0` projected 2027 net ETF inflows, `$72,597` 12-month BTC target); Chainalysis Dec 11, 2026 report (`$30B+`, `610,000+` txs, `35.9% -> 33.0%` exposed share, `3.0%` CEX share of `~$1B` 10yr+ dormant BTC); Galaxy Research Dec 2026 custody tracker (`604,431 BTC` across 5 entities); Michael Saylor Dec 20, 2026 essay (`21,954` Patoshi keys, `~1.1M BTC`, Pollard's rho `2^128` bound); Bittensor mainnet upgrade (`block 9,745,086`, `v500` `pallet-pq-keys`, `EcFrozen`); Circle `Arc` Dec 15 pilot (`SLH-DSA-SHA2-128s` + Thales HSMs + `ERC-4337`); and DeAI TPA Dec 17 Dubai showcase disclosures.

---

## Candidate Glossary Entries (New Terms Referenced in Infrastructure Monographs)

- **`commit-and-prove-zkml` | Commit-and-Prove ZK-ML | Zero-Knowledge**
  - *Plain English:* A verifiable inference architecture (such as Anthropic's `FlashProve`) that separates a one-time offline cryptographic weight commitment from per-query zk-SNARK generation, cutting per-token proving overhead compared to full-model circuit compilation while requiring strict quantization and decode constraints.
  - *Cynic's Translation:* Pre-hashing the 400B haystack offline for 39 minutes so you only spend 70x–95x extra GPU time proving each greedy 1,024-token needle.
  - *Related:* `zkml`, `verifiable-inference`, `zk-snark`, `validity-proof`
- **`execution-blast-radius` | Execution Blast Radius | Agent Infrastructure**
  - *Plain English:* The maximum financial, custody, or state-mutation damage an autonomous agent or unverified inference response can inflict before human review or deterministic circuit limits intervene—used to match verification cost (TEE vs. compact ZK-ML) to dollar risk.
  - *Cynic's Translation:* How much USDC your chatbot can light on fire before anyone notices it swapped your 70B risk model for a toaster.
  - *Related:* `verifiable-inference`, `session-keys`, `agent-wallet`, `tee-attestation`
- **`opendiloco` | OpenDiLoCo | DePIN & Compute**
  - *Plain English:* Prime Intellect's open-source implementation of Distributed Low-Communication (`DiLoCo`) training that runs hundreds of local optimizer steps independently per worker cluster and synchronizes sparse outer-step gradients over wide-area internet links, reducing dependence on `400–800 Gbps` InfiniBand fabrics.
  - *Cynic's Translation:* Teaching scattered GPUs to talk to each other once every few hundred steps because residential fiber chokes on real-time InfiniBand chatter.
  - *Related:* `tensor-parallelism`, `depin`, `cluster-utilization`
