import type { ColorfulFoldersSettings, FolderStyle } from '../common/types';

export type AICacheInput = {
    path: string;
    contentSnippet?: string;
    tags?: string[];
};

export type AICacheSettings = Pick<
    ColorfulFoldersSettings,
    'aiProvider' | 'aiModelName' | 'aiSkipUnchanged'
>;

function legacyAiHash(item: AICacheInput): string {
    return `${item.path}:${item.contentSnippet || ''}:${(item.tags || []).join(',')}`;
}

/**
 * Compact 32-bit FNV-1a hash (`h:<hex>`) to keep `data.json` small on large vaults
 * instead of storing raw 150-char file snippets inside every FolderStyle entry.
 */
export function aiHash(item: AICacheInput): string {
    const raw = legacyAiHash(item);
    let h = 0x811c9dc5;
    for (let i = 0; i < raw.length; i++) {
        h ^= raw.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return `h:${(h >>> 0).toString(16)}`;
}

export function aiSource(settings: AICacheSettings): string {
    return settings.aiProvider === 'ollama'
        ? `ai-ollama:${settings.aiModelName || 'qwen2.5:1.5b'}`
        : `ai-custom:${settings.aiModelName || 'local-model'}`;
}

/**
 * Zero-disk-read fast-path check: returns true if a Markdown file's `mtime` matches
 * the last AI-classified version from the same provider/model, allowing `cachedRead`
 * and all regex snippet passes to be skipped completely.
 */
export function canSkipFileRead(
    mtime: number | undefined,
    style: FolderStyle | string | undefined,
    settings: AICacheSettings,
    force = false
): boolean {
    if (force || settings.aiSkipUnchanged === false) return false;
    if (typeof mtime !== 'number' || !Number.isFinite(mtime)) return false;
    if (typeof style !== 'object' || !style || !style.iconId) return false;
    if (style.iconSource !== aiSource(settings)) return false;
    return typeof style.aiMtime === 'number' && style.aiMtime === mtime;
}

/**
 * Returns true if the stored style can be reused without re-querying the AI provider.
 * Matches both compact FNV-1a hashes (`h:<hex>`) and legacy raw `path:snippet:tags` strings
 * for zero-friction upgrades.
 */
export function canReuseIcon(
    item: AICacheInput,
    style: FolderStyle | string | undefined,
    settings: AICacheSettings,
    force = false
): boolean {
    if (force || settings.aiSkipUnchanged === false) return false;
    if (typeof style !== 'object' || !style || !style.iconId) return false;
    if (style.iconSource !== aiSource(settings)) return false;
    return style.aiHash === aiHash(item) || style.aiHash === legacyAiHash(item);
}
