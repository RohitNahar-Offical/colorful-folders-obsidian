import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

if (typeof globalThis.window === 'undefined') {
    globalThis.window = { setTimeout, clearTimeout };
}

async function loadBundledModule(relPath, obsidianStub = {}) {
    const entry = path.join(rootDir, relPath);
    const result = await esbuild.build({
        entryPoints: [entry],
        bundle: true,
        format: 'cjs',
        platform: 'node',
        external: ['obsidian'],
        write: false
    });
    const mod = { exports: {} };
    const customRequire = (id) => {
        if (id === 'obsidian') return obsidianStub;
        throw new Error(`Unexpected require: ${id}`);
    };
    const fn = new Function('require', 'module', 'exports', result.outputFiles[0].text);
    fn(customRequire, mod, mod.exports);
    return mod.exports;
}

const ops = await loadBundledModule('src/integrations/embeddingVectorOps.ts');
const anchorsMod = await loadBundledModule('src/integrations/conceptAnchors.ts');

function vecNorm(vec) {
    let sum = 0;
    for (let i = 0; i < vec.length; i++) sum += vec[i] * vec[i];
    return Math.sqrt(sum);
}

function makeModelFixture(requestImpl = async () => ({ json: {} }), settingsOverrides = {}) {
    const obsidianStub = {
        requestUrl: requestImpl,
        getIconIds: () => [
            'archive', 'box', 'package', 'receipt', 'dollar-sign', 'scale', 'gavel',
            'file-text', 'calendar', 'clock', 'book-open', 'book', 'sparkles', 'brain',
            'cpu', 'graduation-cap', 'utensils', 'dumbbell', 'shield-check', 'wallet',
            'database', 'code', 'terminal', 'layout', 'palette', 'music', 'headphones',
            'plane', 'compass', 'yin-yang', 'sun-moon', 'circle-dot', 'heart', 'image',
            'quote', 'shopping-cart', 'folder', 'folder-kanban', 'layers', 'notebook',
            'simple-icons-docker', 'simple-icons-typescript', 'simple-icons-amazonaws',
            'simple-icons-spotify'
        ]
    };
    return loadBundledModule('src/integrations/embedingmodel.ts', obsidianStub).then((m) => {
        const plugin = {
            settings: {
                autoIcons: true,
                autoIconVariety: false,
                customFolderColors: {},
                customIconRules: '',
                customIcons: {},
                iconDebugMode: false,
                embeddingEngine: 'builtin',
                embeddingCustomModel: 'nomic-embed-text:latest',
                embeddingCustomEndpoint: 'http://localhost:11434',
                embeddingQuantization: 'float32',
                embeddingTimeoutMs: 2000,
                ...settingsOverrides
            },
            localFileSystemIcons: {},
            getCustomIconsMap: () => ({})
        };
        return { model: new m.EmbeddingModel(plugin), plugin, mod: m };
    });
}

test('dimension-mismatch protection: safeCosineSimilarity & scoreQuantizedRecord never truncate', () => {
    const a = new Float32Array([1, 0, 0, 0]);
    const b = new Float32Array([1, 0, 0]);
    const res = ops.safeCosineSimilarity(a, b);
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'dimension-mismatch');
    assert.equal(res.expected, 3);
    assert.equal(res.actual, 4);

    const rec = ops.storeQuantizedVector(a, 'int8');
    const qRes = ops.scoreQuantizedRecord(b, rec);
    assert.equal(qRes.ok, false);
    assert.equal(qRes.reason, 'dimension-mismatch');

    const bad = new Float32Array([NaN, 0, 0, 0]);
    assert.equal(ops.safeCosineSimilarity(a, bad).reason, 'non-finite');
});

test('Matryoshka slicing: capability-gated prefix slice + L2 renormalization invariants', () => {
    const raw = new Float32Array([3, 4, 12, 0, 5, 12]);
    assert.equal(ops.isMatryoshkaSupported('nomic-embed-text:latest'), true);
    assert.equal(ops.isMatryoshkaSupported('qwen3-embedding:0.6b'), true);
    assert.equal(ops.isMatryoshkaSupported('bge-m3'), false);
    assert.equal(ops.isMatryoshkaSupported('bge-m3', ['bge-m3']), true);

    // Supported model: slices to 2 dims [3, 4] -> normalized [0.6, 0.8]
    const ok = ops.sliceAndNormalizeMatryoshka(raw, 2, 'nomic-embed-text:latest');
    assert.equal(ok.ok, true);
    assert.equal(ok.sliced, true);
    assert.equal(ok.vector.length, 2);
    assert.ok(Math.abs(ok.vector[0] - 0.6) < 1e-6);
    assert.ok(Math.abs(ok.vector[1] - 0.8) < 1e-6);
    assert.ok(Math.abs(vecNorm(ok.vector) - 1.0) < 1e-6);

    // Unsupported model: refuses silent slicing
    const denied = ops.sliceAndNormalizeMatryoshka(raw, 2, 'bge-m3');
    assert.equal(denied.ok, false);
    assert.match(denied.reason, /model-not-matryoshka-capable/);

    // Invalid targetDims > vector length
    const tooBig = ops.sliceAndNormalizeMatryoshka(raw, 16, 'nomic-embed-text:latest');
    assert.equal(tooBig.ok, false);
    assert.match(tooBig.reason, /target-dims-exceeds-vector/);
});

test('Int8 and 1-bit quantization preserve ranking direction and reduce memory footprint', () => {
    const v1 = ops.l2Normalize(new Float32Array([0.8, 0.4, -0.3, 0.2, 0.1, -0.5, 0.6, 0.3, -0.2, 0.7, 0.1, -0.4, 0.5, -0.1, 0.2, 0.9]));
    const v2 = ops.l2Normalize(new Float32Array([-0.8, -0.4, 0.3, -0.2, -0.1, 0.5, -0.6, -0.3, 0.2, -0.7, -0.1, 0.4, -0.5, 0.1, -0.2, -0.9]));

    const f32Rec = ops.storeQuantizedVector(v1, 'float32');
    const i8Rec = ops.storeQuantizedVector(v1, 'int8');
    const bitRec = ops.storeQuantizedVector(v1, 'bit');

    assert.ok(ops.estimateVectorMemoryBytes([i8Rec]) < ops.estimateVectorMemoryBytes([f32Rec]));
    assert.ok(ops.estimateVectorMemoryBytes([bitRec]) < ops.estimateVectorMemoryBytes([i8Rec]));

    const sI8Pos = ops.scoreQuantizedRecord(v1, i8Rec);
    const sI8Neg = ops.scoreQuantizedRecord(v2, i8Rec);
    assert.equal(sI8Pos.ok, true);
    assert.equal(sI8Neg.ok, true);
    assert.ok(sI8Pos.score > 0.99);
    assert.ok(sI8Neg.score < -0.99);

    const sBitPos = ops.scoreQuantizedRecord(v1, bitRec);
    const sBitNeg = ops.scoreQuantizedRecord(v2, bitRec);
    assert.equal(sBitPos.score, 1.0);
    assert.equal(sBitNeg.score, -1.0);
});

test('versioned cache keys invalidate across conceptSetVersion, anchorContentHash, prefixTemplateId, provider, model, endpoint, dimension, quantization, and template changes', () => {
    const base = {
        provider: 'custom',
        model: 'nomic-embed-text',
        endpoint: 'http://localhost:11434',
        dimensions: 768,
        quantization: 'float32',
        templateVersion: 'v2.0',
        conceptSetVersion: anchorsMod.CONCEPT_SET_VERSION,
        anchorContentHash: anchorsMod.CONCEPT_ANCHOR_HASH,
        prefixTemplateId: 'noop-v1',
        matryoshkaEnabled: true
    };
    const k0 = ops.buildVersionedCacheKey(base, 'taxes');
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, conceptSetVersion: 'v2.1' }, 'taxes'));
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, anchorContentHash: 'a:deadbeef' }, 'taxes'));
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, prefixTemplateId: 'nomic-v1' }, 'taxes'));
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, provider: 'builtin' }, 'taxes'));
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, model: 'bge-m3' }, 'taxes'));
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, endpoint: 'http://localhost:1234' }, 'taxes'));
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, dimensions: 512 }, 'taxes'));
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, quantization: 'int8' }, 'taxes'));
    assert.notEqual(k0, ops.buildVersionedCacheKey({ ...base, templateVersion: 'v2.1' }, 'taxes'));
});

test('RRF fusion combines heterogeneous scales by rank and ignores duplicate entries per list', () => {
    const fused = ops.reciprocalRankFusion([
        { items: [{ iconId: 'receipt', score: 0.99 }, { iconId: 'receipt', score: 0.95 }, { iconId: 'dollar-sign', score: 0.5 }], weight: 1.0 },
        { items: [{ iconId: 'dollar-sign', score: 100.0 }, { iconId: 'receipt', score: 50.0 }], weight: 0.85 }
    ], 60);
    assert.equal(fused.length, 2);
    // receipt is rank 1 (w=1.0) + rank 2 (w=0.85); dollar-sign is rank 2 (w=1.0) + rank 1 (w=0.85)
    // receipt wins strictly because its higher-weight list ranks it #1
    assert.equal(fused[0].iconId, 'receipt');
    assert.equal(fused[1].iconId, 'dollar-sign');
    assert.ok(fused[0].score > fused[1].score);
});

test('EmbeddingModel invalidates cache on model/dim change and falls back cleanly on dimension mismatch', async () => {
    let dimToReturn = 4;
    const calls = [];
    const { model, plugin } = await makeModelFixture(
        async (req) => {
            calls.push(req.url);
            const body = JSON.parse(req.body);
            const inputs = Array.isArray(body.input) ? body.input : [body.prompt ?? body.input];
            const makeVec = () => {
                const v = new Array(dimToReturn).fill(0);
                v[0] = 1;
                return v;
            };
            if (req.url.endsWith('/api/embed')) {
                return { json: { embeddings: inputs.map(makeVec) } };
            }
            return { json: { embedding: makeVec() } };
        },
        { embeddingEngine: 'custom', embeddingCustomModel: 'nomic-embed-text:latest', embeddingQuantization: 'int8' }
    );

    // First query warms batched /api/embed concept cache with 4-d vectors
    const r1 = await model.findBestIconsDense('Taxes/2026-Taxes.md', new Float32Array([1, 0, 0, 0]), { topK: 3 });
    assert.ok(r1.length > 0);
    assert.equal(model.getLastTelemetry()?.modeUsed, 'neural-hybrid');
    assert.ok(calls.some((u) => u.endsWith('/api/embed')));
    assert.ok(model.getStoredConceptMemoryBytes() > 0);

    // Pass a mismatched 6-d query vector -> must safely fall back to Mode 1 and clear poisoned cache
    const rMismatch = await model.findBestIconsDense('Taxes/2026-Taxes.md', new Float32Array([1, 0, 0, 0, 0, 0]), { topK: 3 });
    assert.ok(rMismatch.length > 0);
    assert.equal(model.getLastTelemetry()?.modeUsed, 'builtin-fallback');
    assert.equal(model.getLastTelemetry()?.fallbackReason, 'dimension-mismatch');
    assert.equal(model.getStoredConceptMemoryBytes(), 0);

    // Changing model name must clear query LRU cache automatically
    model.findBestIcons('Docker_Compose.yml', { topK: 3 });
    assert.ok(model.getCacheStats().size > 0);
    plugin.settings.embeddingCustomModel = 'bge-m3';
    model.findBestIcons('Docker_Compose.yml', { topK: 3 });
    assert.equal(model.getCacheStats().size, 1);

    // Structured prompt framing contains hierarchy & instruction
    const prompt = model.buildEnrichedPrompt('Work/Finance/Taxes.md', false, { tags: ['#tax'] });
    assert.match(prompt, /Task: Classify this Obsidian note for icon assignment/);
    assert.match(prompt, /Hierarchy: Work > Finance > Taxes\.md/);
    assert.match(prompt, /Tags: #tax/);
});

test('Margin-gated disambiguation keeps ambiguous folder names stable and meaningful', async () => {
    const { model } = await makeModelFixture();
    const cases = [
        { name: 'Archive', allowed: ['archive', 'box', 'package'] },
        { name: 'Taxes', allowed: ['receipt', 'dollar-sign', 'file-text'] },
        { name: 'Contracts', allowed: ['scale', 'gavel', 'file-text'] }
    ];
    for (const tc of cases) {
        const res = model.findBestIcons(tc.name, { topK: 3, isFolder: true });
        assert.ok(res.length > 0);
        assert.ok(tc.allowed.includes(res[0].iconId), `Expected ${tc.name} top-1 in ${tc.allowed.join(',')}, got ${res[0].iconId}`);
    }
});

test('fetchNeuralEmbeddingsBatch falls back cleanly to legacy endpoint on /api/embed failure', async () => {
    const urlsTried = [];
    const { model } = await makeModelFixture(
        async (req) => {
            urlsTried.push(req.url);
            if (req.url.endsWith('/api/embed')) throw new Error('404 Not Found');
            if (req.url.endsWith('/v1/embeddings')) throw new Error('404 Not Found');
            return { json: { embedding: [0.6, 0.8] } };
        },
        { embeddingEngine: 'custom', embeddingCustomModel: 'bge-m3' }
    );

    const vecs = await model.fetchNeuralEmbeddingsBatch(['hello']);
    assert.equal(vecs.length, 1);
    assert.ok(vecs[0] instanceof Float32Array);
    assert.ok(Math.abs(vecNorm(vecs[0]) - 1.0) < 1e-6);
    assert.ok(urlsTried.some((u) => u.endsWith('/api/embed')));
    assert.ok(urlsTried.some((u) => u.endsWith('/api/embeddings')));
});

test('request timeout aborts hung embedding calls cleanly and falls back to null', async () => {
    const { model } = await makeModelFixture(
        async () => new Promise((resolve) => {
            setTimeout(() => resolve({ json: { embedding: [1, 0] } }), 300);
        }),
        { embeddingEngine: 'custom', embeddingCustomModel: 'bge-m3', embeddingTimeoutMs: 40 }
    );

    const t0 = Date.now();
    const vecs = await model.fetchNeuralEmbeddingsBatch(['slow-query']);
    const elapsed = Date.now() - t0;
    assert.deepEqual(vecs, [null]);
    assert.ok(elapsed < 280, `Expected timeout fallback quickly, took ${elapsed}ms`);
});

test('getBatchVectorCandidatesAsync forwards topK and enriched context into neural prompts', async () => {
    const seenPrompts = [];
    const { model } = await makeModelFixture(
        async (req) => {
            const body = JSON.parse(req.body);
            const inputs = Array.isArray(body.input) ? body.input : [body.prompt ?? body.input];
            seenPrompts.push(...inputs);
            return { json: { embeddings: inputs.map(() => [0.6, 0.8]) } };
        },
        { embeddingEngine: 'custom', embeddingCustomModel: 'nomic-embed-text:latest' }
    );

    const map = await model.getBatchVectorCandidatesAsync([
        { path: 'Work/Finance', name: 'Finance', isFolder: true, childSamples: ['Taxes.md', 'Budget.md'], tags: ['money'] }
    ], 5);

    assert.ok(Array.isArray(map['Work/Finance']));
    assert.equal(map['Work/Finance'].length, 5);
    assert.ok(seenPrompts.some((p) => p.includes('Contains: Taxes.md, Budget.md') && p.includes('Tags: money')));
});

test('CONCEPT_ANCHORS taxonomy preserves all 47 keys, anchorContentHash sensitivity, and multi-anchor pooling with hard-negative penalty', () => {
    const keys = Object.keys(anchorsMod.CONCEPT_ANCHORS);
    assert.equal(keys.length, 47);

    // Every concept has 4-6 positives, 2-4 negatives, and 3-6 icons
    for (const key of keys) {
        const def = anchorsMod.CONCEPT_ANCHORS[key];
        assert.ok(def.positives.length >= 4 && def.positives.length <= 6, `${key} positives out of range`);
        assert.ok(def.negatives.length >= 2 && def.negatives.length <= 4, `${key} negatives out of range`);
        assert.ok(def.icons.length >= 3 && def.icons.length <= 6, `${key} icons out of range`);
    }

    // Hash determinism & mutation sensitivity
    const h1 = anchorsMod.computeAnchorContentHash(anchorsMod.CONCEPT_ANCHORS);
    assert.equal(h1, anchorsMod.CONCEPT_ANCHOR_HASH);
    assert.match(h1, /^a:[0-9a-f]+$/);
    const mutated = {
        ...anchorsMod.CONCEPT_ANCHORS,
        wu_wei_daoism: {
            ...anchorsMod.CONCEPT_ANCHORS.wu_wei_daoism,
            positives: [...anchorsMod.CONCEPT_ANCHORS.wu_wei_daoism.positives, 'extra test exemplar']
        }
    };
    assert.notEqual(h1, anchorsMod.computeAnchorContentHash(mutated));

    // Pooling formula: 0.7 * max + 0.3 * mean(top2) - clamp(0, 0.25, 0.35 * maxNeg)
    const noNeg = anchorsMod.poolAnchorSimilarities([0.9, 0.7, 0.2], []);
    // 0.7 * 0.9 + 0.3 * ((0.9 + 0.7) / 2) = 0.63 + 0.24 = 0.87
    assert.ok(Math.abs(noNeg - 0.87) < 1e-6);

    const withNeg = anchorsMod.poolAnchorSimilarities([0.9, 0.7], [0.4]);
    // penalty = 0.4 * 0.35 = 0.14
    assert.ok(Math.abs(withNeg - (0.87 - 0.14)) < 1e-6);

    const cappedNeg = anchorsMod.poolAnchorSimilarities([0.9, 0.7], [1.0]);
    // penalty capped at 0.25
    assert.ok(Math.abs(cappedNeg - (0.87 - 0.25)) < 1e-6);

    // Verify overlapping pairs have explicit hard-negative separation cues
    const overlappingPairs = [
        ['wu_wei_daoism', 'spirituality_meditation', 'meditation'],
        ['wu_wei_daoism', 'yin_yang_balance', 'yin'],
        ['travel_vacation', 'journey_voyage', 'journey'],
        ['food_cooking', 'coffee_beverages', 'coffee'],
        ['coding_development', 'ai_machinelearning', 'neural']
    ];
    for (const [a, b, cue] of overlappingPairs) {
        const negBlob = anchorsMod.CONCEPT_ANCHORS[a].negatives.join(' ').toLowerCase();
        assert.ok(negBlob.includes(cue), `Expected ${a} negatives to separate from ${b} using "${cue}"`);
    }
});

test('embeddinggemma Matryoshka support and asymmetric prefix templates', () => {
    assert.equal(ops.isMatryoshkaSupported('embeddinggemma-2'), true);
    assert.equal(ops.isMatryoshkaSupported('embeddinggemma:300m'), true);

    const vec = new Float32Array([3, 4, 5, 12]);
    const sliced = ops.sliceAndNormalizeMatryoshka(vec, 2, 'embeddinggemma-2');
    assert.equal(sliced.ok, true);
    assert.equal(sliced.sliced, true);
    assert.ok(Math.abs(vecNorm(sliced.vector) - 1.0) < 1e-6);

    assert.equal(ops.resolvePrefixTemplate('nomic-embed-text').id, 'noop-v1');
    const autoNomic = ops.resolvePrefixTemplate('nomic-embed-text:latest', 'auto');
    assert.equal(autoNomic.queryPrefix, 'search_query: ');
    assert.equal(autoNomic.anchorPrefix, 'search_document: ');

    const autoGemma = ops.resolvePrefixTemplate('embeddinggemma-2', 'auto');
    assert.equal(autoGemma.id, 'embeddinggemma-v1');
    assert.ok(autoGemma.queryPrefix.length > 0);

    const custom = ops.resolvePrefixTemplate('bge-m3', 'auto', 'Q: ', 'D: ');
    assert.match(custom.id, /^custom-[0-9a-f]+$/);
    assert.equal(custom.queryPrefix, 'Q: ');
    assert.equal(custom.anchorPrefix, 'D: ');
});

test('shortlistByHamming filters top candidates and flags dimension mismatches', () => {
    const query = ops.l2Normalize(new Float32Array([1, 1, 1, 1, -1, -1, -1, -1]));
    const candidates = [
        { id: 'exact', bits: ops.packBits(query), dims: 8 },
        { id: 'half', bits: ops.packBits(new Float32Array([1, 1, -1, -1, -1, -1, 1, 1])), dims: 8 },
        { id: 'opposite', bits: ops.packBits(new Float32Array([-1, -1, -1, -1, 1, 1, 1, 1])), dims: 8 }
    ];
    const res = ops.shortlistByHamming(query, candidates, 2);
    assert.equal(res.dimensionMismatch, false);
    assert.deepEqual(res.ids, ['exact', 'half']);

    const bad = ops.shortlistByHamming(query, [{ id: 'wrong', bits: ops.packBits(new Float32Array([1, 0, 0, 0])), dims: 4 }], 2);
    assert.equal(bad.dimensionMismatch, true);
    assert.equal(bad.ids.length, 0);
});

test('calibrateConceptScores and inferCoarseDomainPrior normalize scores and detect vault domains', () => {
    const raw = new Map([['a', 0.8], ['b', 0.5], ['c', 0.2]]);
    const zCal = anchorsMod.calibrateConceptScores(raw, 'zscore');
    assert.ok(zCal.get('a') > zCal.get('b') && zCal.get('b') > zCal.get('c'));

    const smCal = anchorsMod.calibrateConceptScores(raw, 'softmax', 0.2);
    const smSum = smCal.get('a') + smCal.get('b') + smCal.get('c');
    assert.ok(Math.abs(smSum - 1.0) < 1e-6);

    const prior = anchorsMod.inferCoarseDomainPrior({
        parentFolder: 'Engineering',
        tags: ['docker', 'sql'],
        childSamples: ['api-server.ts', 'database-schema.sql']
    });
    assert.equal(prior.dominantDomain, 'tech');
    assert.ok((prior.bonuses.get('tech') || 0) > 0);
});

test('cleanSemanticTitle strips Zettelkasten compact IDs and leading emojis while preserving non-English tokens', async () => {
    const { mod } = await makeModelFixture();
    assert.equal(mod.cleanSemanticTitle('20270102-note.md'), 'note');
    assert.equal(mod.cleanSemanticTitle('202701021430_AtomicHabits.md'), 'Atomic Habits');
    assert.equal(mod.cleanSemanticTitle('🚀 20270102-LaunchPlan.md'), 'Launch Plan');
    assert.equal(mod.cleanSemanticTitle('📚 Заметки о книгах.md'), 'Заметки о книгах');
    assert.equal(mod.cleanSemanticTitle('🧘 無為 道家.md'), '無為 道家');
    assert.equal(mod.cleanSemanticTitle('💡 नोट्स.md'), 'नोट्स');
});

test('findBestIconsDense abstains below minConfidenceThreshold and gates tieBreaker on marginThreshold', async () => {
    // Orthogonal vectors: concepts at [1, 0, 0, 0], query at [0, 1, 0, 0] -> pooled = 0 < minConfidence (0.15)
    const { model } = await makeModelFixture(
        async (req) => {
            const body = JSON.parse(req.body);
            const inputs = Array.isArray(body.input) ? body.input : [body.prompt ?? body.input];
            return { json: { embeddings: inputs.map(() => [1, 0, 0, 0]) } };
        },
        {
            embeddingEngine: 'custom',
            embeddingCustomModel: 'nomic-embed-text:latest',
            embeddingMinConfidence: 0.2,
            embeddingMarginThreshold: 0.5,
            embeddingTimeoutMs: 40
        }
    );

    let tieCalled = 0;
    const abstainRes = await model.findBestIconsDense('UnknownThing.md', new Float32Array([0, 1, 0, 0]), {
        topK: 3,
        tieBreaker: async (cands) => { tieCalled++; return cands; }
    });
    assert.ok(abstainRes.length > 0);
    assert.equal(model.getLastTelemetry()?.abstained, true);
    assert.equal(model.getLastTelemetry()?.fallbackReason, 'low-confidence');
    assert.equal(tieCalled, 0, 'tieBreaker must not fire on abstained fallback');

    // Strong vector + generous marginThreshold -> tieBreaker fires and respects timeout fallback
    const resTie = await model.findBestIconsDense('Taxes.md', new Float32Array([1, 0, 0, 0]), {
        topK: 3,
        tieBreaker: async (cands) => {
            tieCalled++;
            return [...cands].reverse();
        }
    });
    assert.equal(tieCalled, 1);
    assert.equal(model.getLastTelemetry()?.tieBreakerCalled, true);
    assert.ok(resTie.length > 0);

    // Timeout fallback in tieBreaker returns deterministic RRF result cleanly
    const resTimeout = await model.findBestIconsDense('Taxes.md', new Float32Array([1, 0, 0, 0]), {
        topK: 3,
        tieBreaker: async () => new Promise((resolve) => setTimeout(() => resolve([{ iconId: 'never', score: 1, matchedTag: 'x', confidence: 'high' }]), 200))
    });
    assert.equal(model.getLastTelemetry()?.tieBreakerCalled, true);
    assert.ok(!resTimeout.some(r => r.iconId === 'never'));

    // Tiny margin threshold -> tieBreaker is NOT called when margin >= threshold
    const { model: tightModel } = await makeModelFixture(
        async (req) => {
            const body = JSON.parse(req.body);
            const inputs = Array.isArray(body.input) ? body.input : [body.prompt ?? body.input];
            return { json: { embeddings: inputs.map(() => [1, 0, 0, 0]) } };
        },
        {
            embeddingEngine: 'custom',
            embeddingCustomModel: 'nomic-embed-text:latest',
            embeddingMarginThreshold: 0.0001
        }
    );
    let tightCalled = 0;
    await tightModel.findBestIconsDense('Docker_Compose.yml', new Float32Array([1, 0, 0, 0]), {
        topK: 3,
        tieBreaker: async (cands) => { tightCalled++; return cands; }
    });
    assert.equal(tightCalled, 0, 'tieBreaker must remain gated when margin >= threshold');
    assert.equal(tightModel.getLastTelemetry()?.tieBreakerCalled, false);
});

test('frontmatter, excerpt, and asymmetric queryPrefix flow into buildEnrichedPrompt and neural batching', async () => {
    const seenPrompts = [];
    const { model } = await makeModelFixture(
        async (req) => {
            const body = JSON.parse(req.body);
            const inputs = Array.isArray(body.input) ? body.input : [body.prompt ?? body.input];
            seenPrompts.push(...inputs);
            return { json: { embeddings: inputs.map(() => [1, 0, 0, 0]) } };
        },
        {
            embeddingEngine: 'custom',
            embeddingCustomModel: 'embeddinggemma-2',
            embeddingPrefixTemplate: 'auto'
        }
    );

    const map = await model.getBatchVectorCandidatesAsync([
        {
            path: 'Philosophy/WuWei.md',
            name: 'WuWei.md',
            isFolder: false,
            parentFolder: 'Philosophy',
            tags: ['daoism'],
            frontmatter: { status: 'evergreen', author: 'Laozi' },
            excerpt: 'Effortless action in harmony with nature.'
        }
    ], 4);

    assert.equal(map['Philosophy/WuWei.md'].length, 4);
    assert.ok(seenPrompts.some(p => p.startsWith('title: none | text: ')), 'anchors should receive anchorPrefix');
    assert.ok(seenPrompts.some(p =>
        p.startsWith('task: search result | query: ') &&
        p.includes('Frontmatter: status=evergreen, author=Laozi') &&
        p.includes('Excerpt: Effortless action in harmony with nature.')
    ), 'queries should receive queryPrefix + frontmatter + excerpt');
});
