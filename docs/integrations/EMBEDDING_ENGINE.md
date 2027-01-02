# Vector Embedding Engine & `CONCEPT_ANCHORS` v2.0

This document describes the two-mode icon-matching and vector retrieval engine in `colorful-folders` (`src/integrations/embedingmodel.ts`, `src/integrations/conceptAnchors.ts`, and `src/integrations/embeddingVectorOps.ts`).

---

## 1. Two-Mode Architecture Contract

| Mode | Trigger | Disk / Network | Latency Target | Key Mechanics |
| :--- | :--- | :--- | :--- | :--- |
| **Mode 1 — Built-in / Offline** | `embeddingEngine: 'builtin'` (and instant fallback) | 0 disk reads, 0 network | `p95 < 5 ms` | Title cleaning, 512-entry LRU, exact/brand/media-extension/phrase/person-name fast exits, IDF-weighted inverted token & 3-gram cosine index, domain boosts, margin-gated disambiguation. |
| **Mode 2 — Neural / Hybrid** | `embeddingEngine: 'custom'` | Local Ollama / OpenAI-compatible API | Timeout-bounded (`embeddingTimeoutMs`, default `4000 ms`) | Batched `/api/embed` (with `/v1/embeddings` and `/api/embeddings` fallbacks), Matryoshka gating + L2 renormalization, multi-prototype `CONCEPT_ANCHORS` pooling, 1-bit Hamming shortlist + `Int8`/`Float32` rescore, z-score calibration, coarse-domain prior, RRF fusion with Mode 1, abstention fallback, optional margin-gated `tieBreaker`. |

`customFolderColors` (`iconSource: 'manual'`) and `customIconRules` always override both modes.

---

## 2. Multi-Prototype `CONCEPT_ANCHORS` Taxonomy (`src/integrations/conceptAnchors.ts`)

- **Version:** `CONCEPT_SET_VERSION = 'v2.0'`
- **Content Hash:** `CONCEPT_ANCHOR_HASH` (deterministic FNV-1a across every concept's `id`, `domain`, `positives`, `negatives`, and `icons`; currently `a:11dd077f`). Any edit to an anchor automatically invalidates in-memory caches.
- **Scale:** **47 built-in concept keys** (100% backward compatible with `DENSE_CONCEPTS`) across 8 coarse domains, totaling **376 anchors**:
  - Thinking, Writing & Knowledge (`knowledge`, 11)
  - Tech, Code & Data (`tech`, 6)
  - Work, Finance & Legal (`work_finance`, 6)
  - Media & Design (`media_design`, 4)
  - Life, Health & Travel (`life_health`, 9)
  - People, Comms & Fun (`people_comms`, 5)
  - Science & Nature (`science_nature`, 3)
  - Habits & Growth (`habits_growth`, 3)
- **Per-Concept Schema:** 5 diverse positive exemplars (including a multilingual cue), 3 hard-negative cues separating overlapping buckets (e.g. `wu_wei_daoism` vs `spirituality_meditation` vs `yin_yang_balance`; `travel_vacation` vs `journey_voyage`; `food_cooking` vs `coffee_beverages`; `coding_development` vs `ai_machinelearning`), 3–6 curated icons, and lightweight affinity tokens.
- **Pooling Formula (`poolAnchorSimilarities`):**

$$\text{pooled} = 0.7 \cdot \max(\text{pos}) + 0.3 \cdot \text{mean}(\text{top}_2(\text{pos})) - \operatorname{clamp}(0,\; 0.25,\; 0.35 \cdot \max(\text{neg}))$$

---

## 3. Four-Stage Hybrid Pipeline (`findBestIconsDense`)

1. **Stage 1 — 1-Bit Hamming Shortlist (`shortlistByHamming`):** Screens all positive prototype 1-bit sign signatures via precomputed popcount LUT. Detects `dimensionMismatch` immediately, clears the in-memory prototype cache, and falls back to Mode 1 (`builtin-fallback`).
2. **Stage 2 — Quantized `Int8` / `Float32` Rescore & Pooling:** Dequantizes shortlisted positive and negative records, runs strict dimension-checked `safeCosineSimilarity()`, and pools scores via `poolAnchorSimilarities()`.
3. **Stage 3 — Calibration, Prior Blend & Abstention:** Applies `calibrateConceptScores(..., 'zscore')` (mitigating the 11-vs-3 domain bucket-count skew), blends `inferCoarseDomainPrior()` from `parentFolder`, `tags`, and `childSamples` plus affinity token bonuses, and **abstains cleanly** (`abstained: true`, `fallbackReason: 'low-confidence'`) when the best raw pooled score is below `embeddingMinConfidence` (default `0.15`).
4. **Stage 4 — Hybrid RRF Fusion & Margin-Gated Tie-Breaker:** Fuses dense icon ranks (weight `1.0`) and Mode 1 sparse ranks (weight `0.85`) via `reciprocalRankFusion()` (`k = 60`), applies context boosts and canonical alias disambiguation, and invokes an optional `tieBreaker` callback **only when** `top1 - top2 < embeddingMarginThreshold` (default `0.06`), guarded by `embeddingTimeoutMs`.

---

## 4. Prefix Templates, Matryoshka & Namespace Hygiene (`src/integrations/embeddingVectorOps.ts`)

- **Asymmetric Prefix Presets (`resolvePrefixTemplate`):** Defaults to `noop` (`''` / `''`) for backward compatibility. Built-in presets: `auto`, `nomic`, `e5`, `qwen3`, `bge`, `embeddinggemma`, or user-supplied `embeddingQueryPrefix` / `embeddingAnchorPrefix`.
- **Capability-Gated Matryoshka Slicing (`isMatryoshkaSupported` / `sliceAndNormalizeMatryoshka`):** Prefix truncation + L2 renormalization is allowed only for known MRL models (`nomic-embed`, `mxbai-embed`, `qwen3-embedding`, `text-embedding-3`, `jina-embeddings-v3`, `snowflake-arctic-embed`, `gte-*`, `embeddinggemma`) or models listed in `embeddingMatryoshkaModels`. Unsupported models and invalid target dimensions are rejected cleanly with fallback.
- **Versioned Cache Keys (`buildVersionedCacheKey`):** Every in-memory cache/namespace key encodes:
  `templateVersion | c:conceptSetVersion | anchorContentHash | p:prefixTemplateId | provider | model | endpoint | d<dimensions> | quantization | queryKey`.
  All vectors remain strictly in-memory (**zero `data.json` vector bloat**).
- **Title Normalization (`cleanSemanticTitle`):** Hoisted Unicode regexes strip leading emojis/pictographs, dates, Zettelkasten compact IDs (`20270102-note`, `202701021430_Title`), version/chapter prefixes, and extensions while preserving non-English Unicode tokens (Cyrillic, CJK, Devanagari, accented Latin). `buildWeightedTokenMap()` preserves Unicode letters/numbers.
- **Brand Prefix Guard:** Both query names and brand keys must have length `>= 3` in the prefix scan, preventing 1-letter brands (e.g. `x`) from spuriously matching unrelated filenames (`xqzwvbnmkjpl.md` → `simple-icons-x`).

---

## 5. Benchmark Comparison (34-Case `test.md` Suite)

Apples-to-apples run against the **34-case** `test.md` suite (19 original + 15 hard cases) in the same Node runtime:

| Metric | Old (`f100691` / v5.1.4 base) | Previous (`4067bfb` / Phase 1–4) | Current (v2.0) | Δ Old → Current |
| :--- | :---: | :---: | :---: | :---: |
| **Precision @ 1 (Top-1)** | 73.5% (25/34) | 79.4% (27/34) | **79.4% (27/34)** | **+5.9%** (+2) |
| **Precision @ 3 (Top-3)** | 91.2% (31/34) | 100.0% (34/34) | **100.0% (34/34)** | **+8.8%** (+3) |
| **MRR** | 0.819 | 0.892 | **0.892** | **+0.073** |
| **Mode 1 Latency (p50)** | 0.035 ms | 0.038 ms | 0.040 ms | +0.005 ms |
| **Mode 1 Latency (p95)** | 1.452 ms | 0.386 ms | **0.220 ms** | **−1.232 ms** |
| **Mode 1 Latency (max)** | 4.441 ms | 1.915 ms | **1.238 ms** | **−3.203 ms** |
| **Ambiguous Folders** (`Archive`, `Taxes`, `Contracts`) | 1/3 | 3/3 | **3/3** | **+2 fixed** |
| **Abstention** (`xqzwvbnmkjpl.md`) | FAIL (`simple-icons-x`, `high`) | FAIL (`simple-icons-x`, `high`) | **PASS** (`file-text`, `low`) | Fixed |
| **Zettelkasten / Emoji / Cyrillic** | FAIL | FAIL | **PASS** | Fixed |
| **Hard-Negative Separation (taxonomy)** | N/A | N/A | **5/5 pass** | New |

### Memory Footprint (1024 dimensions)

| Representation | Vectors | Float32 | Int8 | 1-bit |
| :--- | :---: | :---: | :---: | :---: |
| Single-centroid baseline | 47 | 188.0 KB | 47.4 KB | 5.9 KB |
| Multi-prototype `CONCEPT_ANCHORS` v2.0 | 376 | — | 378.9 KB | 47.0 KB (shortlist) |

### Key Per-Case Changes (`f100691` → Current)
- **Fixed FAIL → PASS:** `2027-01-02-StandupNotes.md` (`book-open` → `calendar`, P@1), `Rent_and_Utilities_January.pdf` (`wrench` FAIL → P@3), `Chess_Opening_Strategy_Notes.md` (`target` FAIL → `book-open`, P@3).
- **Upgraded P@3 → P@1:** `QuickMorningMeditation.md` (`zap` → `sparkles`), `DeepLearning_NeuralNet_Weights.py` (`graduation-cap` → `cpu`).
- **Minor trade-off:** `Indie_RPG_Quest_Design_Doc.md` shifted from `gamepad-2` (P@1) to `palette` (still P@3).

---

## 6. Verification Commands

```bash
npx tsc --noEmit
npm run build
npm run lint
node --test tests/embedding_vector_ops.test.mjs tests/ai_cache.test.mjs
node tests/benchmark_embeddings.js
```
