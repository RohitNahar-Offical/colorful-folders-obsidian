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

test('versioned cache keys invalidate across provider, model, endpoint, dimension, quantization, and template changes', () => {
    const base = {
        provider: 'custom',
        model: 'nomic-embed-text',
        endpoint: 'http://localhost:11434',
        dimensions: 768,
        quantization: 'float32',
        templateVersion: 'v2.0',
        matryoshkaEnabled: true
    };
    const k0 = ops.buildVersionedCacheKey(base, 'taxes');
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
