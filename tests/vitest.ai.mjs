// npx --yes vitest@3 run --config tests/vitest.ai.mjs tests/AIIconClassifier.test.ts
import { fileURLToPath } from 'node:url';

export default {
    resolve: { alias: { obsidian: fileURLToPath(new URL('./obsidian.ai.mjs', import.meta.url)) } },
    test: { globals: true }
};
