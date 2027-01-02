/**
 * Pure vector math, cache-key versioning, quantization, Matryoshka slicing,
 * and Reciprocal Rank Fusion (RRF) helpers for EmbeddingModel.
 * Zero Obsidian imports so every invariant is deterministically testable in Node.
 */

export const PROMPT_TEMPLATE_VERSION = 'v2.0';
export const DEFAULT_RRF_K = 60;
export const DEFAULT_EMBED_TIMEOUT_MS = 4000;
export const DEFAULT_MARGIN_THRESHOLD = 0.06;
export const DEFAULT_MIN_CONFIDENCE = 0.15;
export const DEFAULT_SHORTLIST_K = 16;

export type EmbeddingQuantizationMode = 'float32' | 'int8' | 'bit';
export type EmbeddingModeUsed = 'builtin' | 'neural-hybrid' | 'builtin-fallback';

export interface PrefixTemplateConfig {
    id: string;
    queryPrefix: string;
    anchorPrefix: string;
}

const PREFIX_TEMPLATE_PRESETS: Readonly<Record<string, PrefixTemplateConfig>> = {
    noop: { id: 'noop-v1', queryPrefix: '', anchorPrefix: '' },
    nomic: { id: 'nomic-v1', queryPrefix: 'search_query: ', anchorPrefix: 'search_document: ' },
    e5: { id: 'e5-v1', queryPrefix: 'query: ', anchorPrefix: 'passage: ' },
    qwen3: {
        id: 'qwen3-v1',
        queryPrefix: 'Instruct: Match this Obsidian note or folder to the closest icon concept\nQuery: ',
        anchorPrefix: ''
    },
    bge: {
        id: 'bge-v1',
        queryPrefix: 'Represent this sentence for searching relevant icon concepts: ',
        anchorPrefix: ''
    },
    embeddinggemma: {
        id: 'embeddinggemma-v1',
        queryPrefix: 'task: search result | query: ',
        anchorPrefix: 'title: none | text: '
    }
};

/**
 * Resolves asymmetric query/anchor prompt prefixes.
 * Defaults to no-op for backward compatibility unless a template or custom prefix is configured.
 */
export function resolvePrefixTemplate(
    modelName: string,
    templateKey?: string,
    customQueryPrefix?: string,
    customAnchorPrefix?: string
): PrefixTemplateConfig {
    if (customQueryPrefix || customAnchorPrefix) {
        const qp = customQueryPrefix || '';
        const ap = customAnchorPrefix || '';
        const idTag = `${qp}|${ap}`;
        let h = 0x811c9dc5;
        for (let i = 0; i < idTag.length; i++) {
            h ^= idTag.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        return { id: `custom-${(h >>> 0).toString(16)}`, queryPrefix: qp, anchorPrefix: ap };
    }
    const key = (templateKey || 'noop').trim().toLowerCase();
    if (key === 'auto') {
        const m = (modelName || '').trim().toLowerCase();
        if (m.startsWith('nomic-embed')) return PREFIX_TEMPLATE_PRESETS.nomic;
        if (m.startsWith('qwen3-embedding')) return PREFIX_TEMPLATE_PRESETS.qwen3;
        if (m.startsWith('embeddinggemma')) return PREFIX_TEMPLATE_PRESETS.embeddinggemma;
        if (m.includes('e5')) return PREFIX_TEMPLATE_PRESETS.e5;
        if (m.includes('bge')) return PREFIX_TEMPLATE_PRESETS.bge;
        return PREFIX_TEMPLATE_PRESETS.noop;
    }
    return PREFIX_TEMPLATE_PRESETS[key] || PREFIX_TEMPLATE_PRESETS.noop;
}

export interface EmbeddingProviderMeta {
    provider: 'builtin' | 'custom';
    model: string;
    endpoint: string;
    dimensions: number; // 0 = model native / unpinned
    quantization: EmbeddingQuantizationMode;
    templateVersion: string;
    conceptSetVersion: string;
    anchorContentHash: string;
    prefixTemplateId: string;
    matryoshkaEnabled: boolean;
}

export interface EmbeddingTelemetry {
    modeUsed: EmbeddingModeUsed;
    latencyMs: number;
    margin: number; // top1Score - top2Score (top1Score when <2 results)
    cacheHit: boolean;
    disambiguated: boolean;
    abstained?: boolean;
    tieBreakerCalled?: boolean;
    shortlistSize?: number;
    coarseDomain?: string | null;
    fallbackReason?: string;
    dimensions?: number;
    providerMeta: EmbeddingProviderMeta;
}

export interface QuantizedVectorRecord {
    mode: EmbeddingQuantizationMode;
    dims: number;
    float32?: Float32Array;
    int8?: Int8Array;
    scale?: number;
    bits?: Uint8Array;
}

export type SimilarityResult =
    | { ok: true; score: number }
    | { ok: false; reason: 'empty' | 'dimension-mismatch' | 'non-finite'; expected: number; actual: number };

const KNOWN_MATRYOSHKA_PATTERNS: readonly RegExp[] = [
    /^nomic-embed/i,
    /^mxbai-embed/i,
    /^qwen3-embedding/i,
    /^text-embedding-3/i,
    /^jina-embeddings-v3/i,
    /^snowflake-arctic-embed/i,
    /^gte-(?:modern|large|base)/i,
    /^embeddinggemma/i
];

// Precomputed popcount lookup table for 0..255 (fast 1-bit Hamming distance)
const POPCOUNT_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
    let n = i;
    let c = 0;
    while (n > 0) {
        c += n & 1;
        n >>>= 1;
    }
    POPCOUNT_LUT[i] = c;
}

/**
 * Capability gate for Matryoshka prefix slicing.
 * Only allows slicing models explicitly known to support MRL or listed by the user.
 */
export function isMatryoshkaSupported(modelName: string, allowList?: readonly string[]): boolean {
    const clean = (modelName || '').trim().toLowerCase();
    if (!clean) return false;
    if (allowList && allowList.some(entry => entry.trim().toLowerCase() === clean)) {
        return true;
    }
    // Strip optional Ollama tag suffix (e.g. "nomic-embed-text:latest" -> "nomic-embed-text")
    const base = clean.split(':')[0];
    return KNOWN_MATRYOSHKA_PATTERNS.some(rx => rx.test(clean) || rx.test(base));
}

/**
 * L2-normalizes a vector in place or into a fresh Float32Array.
 * Returns null if the vector is empty, zero-norm, or contains non-finite values.
 */
export function l2Normalize(vec: ArrayLike<number>, inPlace = false): Float32Array | null {
    if (!vec || vec.length === 0) return null;
    const out = inPlace && vec instanceof Float32Array ? vec : new Float32Array(vec.length);
    let normSq = 0;
    for (let i = 0; i < vec.length; i++) {
        const val = vec[i];
        if (!Number.isFinite(val)) return null;
        if (out !== vec) out[i] = val;
        normSq += val * val;
    }
    if (normSq <= 0 || !Number.isFinite(normSq)) return null;
    const invNorm = 1.0 / Math.sqrt(normSq);
    for (let i = 0; i < out.length; i++) {
        out[i] *= invNorm;
    }
    return out;
}

/**
 * Guarded Matryoshka prefix slicing + L2 renormalization.
 * Never silently slices unsupported models or invalid target dimensions.
 */
export function sliceAndNormalizeMatryoshka(
    vec: Float32Array,
    targetDims: number | undefined,
    modelName: string,
    allowList?: readonly string[]
): { ok: true; vector: Float32Array; sliced: boolean } | { ok: false; reason: string } {
    if (!vec || vec.length === 0) {
        return { ok: false, reason: 'empty-vector' };
    }
    if (!targetDims || targetDims <= 0 || targetDims === vec.length) {
        const norm = l2Normalize(vec, false);
        return norm ? { ok: true, vector: norm, sliced: false } : { ok: false, reason: 'invalid-vector-values' };
    }
    if (!Number.isInteger(targetDims)) {
        return { ok: false, reason: 'non-integer-target-dims' };
    }
    if (targetDims > vec.length) {
        return { ok: false, reason: `target-dims-exceeds-vector (${targetDims} > ${vec.length})` };
    }
    if (!isMatryoshkaSupported(modelName, allowList)) {
        return { ok: false, reason: `model-not-matryoshka-capable:${modelName}` };
    }
    const sliced = vec.slice(0, targetDims);
    const norm = l2Normalize(sliced, true);
    if (!norm) {
        return { ok: false, reason: 'zero-or-non-finite-after-slice' };
    }
    return { ok: true, vector: norm, sliced: true };
}

/**
 * Symmetric per-vector Int8 quantization (-127..127) with scale factor.
 * Reduces stored concept vector RAM by ~4x compared to Float32Array.
 */
export function quantizeInt8(vec: Float32Array): { data: Int8Array; scale: number; dims: number } {
    const dims = vec.length;
    let maxAbs = 0;
    for (let i = 0; i < dims; i++) {
        const a = Math.abs(vec[i]);
        if (a > maxAbs) maxAbs = a;
    }
    const scale = maxAbs > 0 ? maxAbs / 127 : 1.0;
    const invScale = maxAbs > 0 ? 127 / maxAbs : 0;
    const data = new Int8Array(dims);
    for (let i = 0; i < dims; i++) {
        const q = Math.round(vec[i] * invScale);
        data[i] = q > 127 ? 127 : q < -127 ? -127 : q;
    }
    return { data, scale, dims };
}

export function dequantizeInt8(data: Int8Array, scale: number): Float32Array {
    const out = new Float32Array(data.length);
    for (let i = 0; i < data.length; i++) {
        out[i] = data[i] * scale;
    }
    return out;
}

/**
 * 1-bit sign quantization (8 dimensions per byte) for ultra-compact stored vectors (~32x smaller).
 */
export function packBits(vec: Float32Array): Uint8Array {
    const byteLen = (vec.length + 7) >>> 3;
    const bytes = new Uint8Array(byteLen);
    for (let i = 0; i < vec.length; i++) {
        if (vec[i] >= 0) {
            bytes[i >>> 3] |= 1 << (i & 7);
        }
    }
    return bytes;
}

/**
 * Returns normalized Hamming similarity in [-1, 1] matching cosine sign agreement.
 */
export function hammingSimilarity(a: Uint8Array, b: Uint8Array, dims: number): number {
    if (dims <= 0 || a.length !== b.length) return 0;
    let diffBits = 0;
    const fullBytes = dims >>> 3;
    for (let i = 0; i < fullBytes; i++) {
        diffBits += POPCOUNT_LUT[(a[i] ^ b[i]) & 0xff];
    }
    const rem = dims & 7;
    if (rem > 0) {
        const mask = (1 << rem) - 1;
        diffBits += POPCOUNT_LUT[(a[fullBytes] ^ b[fullBytes]) & mask];
    }
    // Map [0..dims] bit mismatches to [+1..-1]
    return 1.0 - (2.0 * diffBits) / dims;
}

export function storeQuantizedVector(vec: Float32Array, mode: EmbeddingQuantizationMode): QuantizedVectorRecord {
    const normalized = l2Normalize(vec, false);
    if (!normalized) {
        return { mode: 'float32', dims: 0, float32: new Float32Array(0) };
    }
    if (mode === 'int8') {
        const q = quantizeInt8(normalized);
        return { mode: 'int8', dims: q.dims, int8: q.data, scale: q.scale };
    }
    if (mode === 'bit') {
        return { mode: 'bit', dims: normalized.length, bits: packBits(normalized) };
    }
    return { mode: 'float32', dims: normalized.length, float32: normalized };
}

export function dequantizeVector(record: QuantizedVectorRecord): Float32Array | null {
    if (record.dims === 0) return null;
    if (record.mode === 'float32' && record.float32) {
        return record.float32;
    }
    if (record.mode === 'int8' && record.int8 && record.scale !== undefined) {
        return l2Normalize(dequantizeInt8(record.int8, record.scale), true);
    }
    if (record.mode === 'bit' && record.bits) {
        const out = new Float32Array(record.dims);
        for (let i = 0; i < record.dims; i++) {
            out[i] = (record.bits[i >>> 3] & (1 << (i & 7))) !== 0 ? 1 : -1;
        }
        return l2Normalize(out, true);
    }
    return null;
}

/**
 * Strict dimension-checked cosine similarity between two L2-normalized vectors.
 * Never silently truncates mismatched dimensions.
 */
export function safeCosineSimilarity(
    vecA: Float32Array | number[],
    vecB: Float32Array | number[]
): SimilarityResult {
    if (!vecA || !vecB || vecA.length === 0 || vecB.length === 0) {
        return { ok: false, reason: 'empty', expected: vecB?.length ?? 0, actual: vecA?.length ?? 0 };
    }
    if (vecA.length !== vecB.length) {
        return { ok: false, reason: 'dimension-mismatch', expected: vecB.length, actual: vecA.length };
    }
    let dot = 0;
    for (let i = 0; i < vecA.length; i++) {
        const a = vecA[i];
        const b = vecB[i];
        if (!Number.isFinite(a) || !Number.isFinite(b)) {
            return { ok: false, reason: 'non-finite', expected: vecB.length, actual: vecA.length };
        }
        dot += a * b;
    }
    return { ok: true, score: dot };
}

/**
 * Fast approximate similarity against a stored QuantizedVectorRecord (used for candidate scoring),
 * with strict dimension validation.
 */
export function scoreQuantizedRecord(
    queryVec: Float32Array,
    record: QuantizedVectorRecord,
    queryBits?: Uint8Array
): SimilarityResult {
    if (!queryVec || queryVec.length === 0 || record.dims === 0) {
        return { ok: false, reason: 'empty', expected: record.dims, actual: queryVec?.length ?? 0 };
    }
    if (queryVec.length !== record.dims) {
        return { ok: false, reason: 'dimension-mismatch', expected: record.dims, actual: queryVec.length };
    }
    if (record.mode === 'float32' && record.float32) {
        return safeCosineSimilarity(queryVec, record.float32);
    }
    if (record.mode === 'int8' && record.int8 && record.scale !== undefined) {
        let dot = 0;
        const scale = record.scale;
        const data = record.int8;
        for (let i = 0; i < record.dims; i++) {
            dot += queryVec[i] * (data[i] * scale);
        }
        return Number.isFinite(dot)
            ? { ok: true, score: dot }
            : { ok: false, reason: 'non-finite', expected: record.dims, actual: queryVec.length };
    }
    if (record.mode === 'bit' && record.bits) {
        const bits = queryBits ?? packBits(queryVec);
        return { ok: true, score: hammingSimilarity(bits, record.bits, record.dims) };
    }
    return { ok: false, reason: 'empty', expected: record.dims, actual: queryVec.length };
}

/**
 * Deterministic versioned cache key ensuring zero stale hits across
 * conceptSetVersion, anchorContentHash, prefixTemplateId, provider, model,
 * endpoint, dimension, quantization, or prompt-template changes.
 */
export function buildVersionedCacheKey(
    meta: EmbeddingProviderMeta,
    normalizedQueryKey: string
): string {
    const cleanModel = (meta.model || 'builtin').trim().toLowerCase();
    const cleanEndpoint = meta.provider === 'custom' ? (meta.endpoint || '').trim().toLowerCase().replace(/\/+$/, '') : 'local';
    return `${meta.templateVersion}|c:${meta.conceptSetVersion}|${meta.anchorContentHash}|p:${meta.prefixTemplateId}|${meta.provider}|${cleanModel}|${cleanEndpoint}|d${meta.dimensions}|${meta.quantization}|${normalizedQueryKey}`;
}

export interface ShortlistCandidateInput {
    id: string;
    bits: Uint8Array;
    dims: number;
    records: readonly QuantizedVectorRecord[];
}

/**
 * Two-stage retrieval:
 * 1. Ultra-fast 1-bit Hamming shortlist across all candidates.
 * 2. Exact Int8 / Float32 cosine rescoring on the shortlisted pool only.
 */
export function shortlistByHamming(
    queryVec: Float32Array,
    candidates: ReadonlyArray<{ id: string; bits: Uint8Array; dims: number }>,
    shortlistK = DEFAULT_SHORTLIST_K
): { ids: string[]; dimensionMismatch: boolean } {
    const queryBits = packBits(queryVec);
    const scored: Array<{ id: string; sim: number }> = [];
    let dimensionMismatch = false;

    for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (c.dims !== queryVec.length) {
            dimensionMismatch = true;
            continue;
        }
        scored.push({ id: c.id, sim: hammingSimilarity(queryBits, c.bits, c.dims) });
    }

    scored.sort((a, b) => b.sim - a.sim);
    const limit = Math.min(Math.max(0, shortlistK), scored.length);
    const ids: string[] = [];
    for (let i = 0; i < limit; i++) ids.push(scored[i].id);
    return { ids, dimensionMismatch };
}

export interface RankedCandidate {
    iconId: string;
    score: number;
}

export interface RRFListInput {
    items: readonly RankedCandidate[];
    weight: number;
}

/**
 * Reciprocal Rank Fusion (RRF): combines multiple heterogeneous rankings cleanly
 * without assuming their raw scores share a comparable scale.
 *   score(d) = Σ weight_r / (k + rank_r(d))   (1-indexed rank)
 */
export function reciprocalRankFusion(
    rankings: readonly RRFListInput[],
    k = DEFAULT_RRF_K
): RankedCandidate[] {
    const safeK = Math.max(1, k);
    const fused = new Map<string, number>();

    for (const list of rankings) {
        if (!list.items || list.weight <= 0) continue;
        const seen = new Set<string>();
        let rank = 0;
        for (const item of list.items) {
            if (!item?.iconId || seen.has(item.iconId)) continue;
            seen.add(item.iconId);
            rank++;
            const contrib = list.weight / (safeK + rank);
            fused.set(item.iconId, (fused.get(item.iconId) || 0) + contrib);
        }
    }

    return Array.from(fused.entries())
        .map(([iconId, score]) => ({ iconId, score }))
        .sort((a, b) => b.score - a.score);
}

/**
 * Estimates raw backing typed-array memory usage (in bytes) of stored concept records.
 */
export function estimateVectorMemoryBytes(records: Iterable<QuantizedVectorRecord>): number {
    let bytes = 0;
    for (const rec of records) {
        if (rec.float32) bytes += rec.float32.byteLength;
        if (rec.int8) bytes += rec.int8.byteLength + 8; // + float64 scale
        if (rec.bits) bytes += rec.bits.byteLength;
    }
    return bytes;
}
