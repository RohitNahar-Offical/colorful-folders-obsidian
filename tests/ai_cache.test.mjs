import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function loadAiCache() {
    const entry = path.join(rootDir, 'src', 'integrations', 'aiCache.ts');
    const result = await esbuild.build({
        entryPoints: [entry],
        bundle: true,
        format: 'cjs',
        platform: 'node',
        write: false
    });
    const mod = { exports: {} };
    const fn = new Function('module', 'exports', result.outputFiles[0].text);
    fn(mod, mod.exports);
    return mod.exports;
}

const { aiHash, aiSource, canReuseIcon, canSkipFileRead } = await loadAiCache();

test('aiHash produces compact deterministic FNV-1a h:<hex> format', () => {
    const item = { path: 'Work/Plan.md', contentSnippet: 'Review Q1', tags: ['work', 'plan'] };
    const h1 = aiHash(item);
    const h2 = aiHash({ ...item });
    assert.match(h1, /^h:[0-9a-f]{1,8}$/);
    assert.equal(h1, h2);
    assert.notEqual(h1, aiHash({ ...item, contentSnippet: 'Review Q2' }));
    assert.notEqual(h1, aiHash({ ...item, tags: ['work'] }));
    assert.notEqual(h1, aiHash({ ...item, path: 'Work/Other.md' }));
});

test('aiSource formats ollama and custom providers with defaults', () => {
    assert.equal(aiSource({ aiProvider: 'ollama', aiModelName: '' }), 'ai-ollama:qwen2.5:1.5b');
    assert.equal(aiSource({ aiProvider: 'ollama', aiModelName: 'llama3.2:1b' }), 'ai-ollama:llama3.2:1b');
    assert.equal(aiSource({ aiProvider: 'custom', aiModelName: '' }), 'ai-custom:local-model');
    assert.equal(aiSource({ aiProvider: 'custom', aiModelName: 'free' }), 'ai-custom:free');
});

test('canReuseIcon accepts compact FNV-1a hash and legacy raw hash', () => {
    const item = { path: 'Work/Plan.md', contentSnippet: 'Review', tags: ['a', 'b'] };
    const settings = { aiProvider: 'custom', aiModelName: 'free', aiSkipUnchanged: true };
    const compactStyle = { iconId: 'calendar', iconSource: 'ai-custom:free', aiHash: aiHash(item) };
    const legacyStyle = { iconId: 'calendar', iconSource: 'ai-custom:free', aiHash: 'Work/Plan.md:Review:a,b' };

    assert.equal(canReuseIcon(item, compactStyle, settings), true);
    assert.equal(canReuseIcon(item, legacyStyle, settings), true);
    assert.equal(canReuseIcon(item, compactStyle, { ...settings, aiModelName: 'other' }), false);
    assert.equal(canReuseIcon(item, compactStyle, { ...settings, aiProvider: 'ollama' }), false);
    assert.equal(canReuseIcon(item, compactStyle, { ...settings, aiSkipUnchanged: false }), false);
    assert.equal(canReuseIcon(item, compactStyle, settings, true), false);
    assert.equal(canReuseIcon(item, { ...compactStyle, iconSource: 'embedding' }, settings), false);
    assert.equal(canReuseIcon(item, { ...compactStyle, iconId: '' }, settings), false);
});

test('canSkipFileRead enables zero-disk-read fast path when mtime matches', () => {
    const settings = { aiProvider: 'custom', aiModelName: 'free', aiSkipUnchanged: true };
    const style = { iconId: 'book', iconSource: 'ai-custom:free', aiMtime: 1700000000 };

    assert.equal(canSkipFileRead(1700000000, style, settings), true);
    assert.equal(canSkipFileRead(1700000001, style, settings), false);
    assert.equal(canSkipFileRead(undefined, style, settings), false);
    assert.equal(canSkipFileRead(1700000000, { iconId: 'book', iconSource: 'ai-custom:free' }, settings), false);
    assert.equal(canSkipFileRead(1700000000, style, settings, true), false);
    assert.equal(canSkipFileRead(1700000000, style, { ...settings, aiSkipUnchanged: false }), false);
    assert.equal(canSkipFileRead(1700000000, style, { ...settings, aiModelName: 'other' }), false);
});

test('Russian locale exists and contains every key from en.ts', () => {
    const enText = fs.readFileSync(path.join(rootDir, 'src', 'lang', 'locale', 'en.ts'), 'utf8');
    const ruText = fs.readFileSync(path.join(rootDir, 'src', 'lang', 'locale', 'ru.ts'), 'utf8');
    const keyRe = /^\s*"([^"]+)":/gm;
    const enKeys = [...enText.matchAll(keyRe)].map((m) => m[1]);
    const ruKeys = new Set([...ruText.matchAll(keyRe)].map((m) => m[1]));
    const missing = enKeys.filter((k) => !ruKeys.has(k));
    assert.deepEqual(missing, [], `Missing Russian keys: ${missing.join(', ')}`);
});

test('all non-English locales contain the 7 new AI incremental & suggest keys', () => {
    const required = [
        'settings.ai.skip.name',
        'settings.ai.skip.desc',
        'notice.ai_unchanged',
        'menu.ai_suggest',
        'command.ai_suggest',
        'notice.ai_no_suggestion',
        'notice.ai_suggested'
    ];
    for (const file of ['de.ts', 'es.ts', 'fr.ts', 'ja.ts', 'ru.ts', 'sk.ts', 'zh-cn.ts', 'zh-tw.ts']) {
        const text = fs.readFileSync(path.join(rootDir, 'src', 'lang', 'locale', file), 'utf8');
        for (const key of required) {
            assert.ok(text.includes(`"${key}"`), `${file} missing key "${key}"`);
        }
    }
});

test('embedding namespace hygiene exports non-empty deterministic concept metadata', async () => {
    const opsEntry = path.join(rootDir, 'src', 'integrations', 'embeddingVectorOps.ts');
    const ancEntry = path.join(rootDir, 'src', 'integrations', 'conceptAnchors.ts');
    const [opsOut, ancOut] = await Promise.all([
        esbuild.build({ entryPoints: [opsEntry], bundle: true, format: 'cjs', platform: 'node', write: false }),
        esbuild.build({ entryPoints: [ancEntry], bundle: true, format: 'cjs', platform: 'node', write: false })
    ]);
    const loadCjs = (code) => {
        const mod = { exports: {} };
        new Function('module', 'exports', code)(mod, mod.exports);
        return mod.exports;
    };
    const ops = loadCjs(opsOut.outputFiles[0].text);
    const anc = loadCjs(ancOut.outputFiles[0].text);

    assert.ok(anc.CONCEPT_SET_VERSION.length > 0);
    assert.match(anc.CONCEPT_ANCHOR_HASH, /^a:[0-9a-f]+$/);
    assert.equal(Object.keys(anc.CONCEPT_ANCHORS).length, 47);
    const meta = {
        provider: 'builtin',
        model: 'builtin-idf-v2',
        endpoint: 'local',
        dimensions: 0,
        quantization: 'float32',
        templateVersion: ops.PROMPT_TEMPLATE_VERSION,
        conceptSetVersion: anc.CONCEPT_SET_VERSION,
        anchorContentHash: anc.CONCEPT_ANCHOR_HASH,
        prefixTemplateId: 'noop-v1',
        matryoshkaEnabled: false
    };
    const k = ops.buildVersionedCacheKey(meta, 'taxes');
    assert.ok(k.includes(`c:${anc.CONCEPT_SET_VERSION}`));
    assert.ok(k.includes(anc.CONCEPT_ANCHOR_HASH));
    assert.ok(k.includes('p:noop-v1'));
});
