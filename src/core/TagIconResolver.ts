import type { CachedMetadata } from 'obsidian';
import { AutoIconData } from '../common/types';
import { LRUCache } from '../common/LRUCache';
import { applyVarietyRotation, extractNormalizedTags } from '../common/utils';

export type TagLookupFn = (tag: string) => AutoIconData | null;

/**
 * Resolves icons from Markdown note tags with O(1) base-match memoization
 * and path-salted variety rotation.
 *
 * Completely decoupled from TagColorSync (which strictly owns CSS pill/pane colors).
 */
export class TagIconResolver {
    private _tagBaseCache = new LRUCache<string, AutoIconData | null>(512);

    clearCache(): void {
        this._tagBaseCache.clear();
    }

    /**
     * Resolve an icon from a note's frontmatter/inline tags.
     * Nested tags (e.g. "bca/computer-network/arp") are evaluated right-to-left
     * so the most specific segment wins.
     */
    resolve(
        cache: CachedMetadata | null | undefined,
        itemKey: string,
        varietyEnabled: boolean,
        varietySeed: number,
        lookupTagBase: TagLookupFn
    ): AutoIconData | null {
        const tags = extractNormalizedTags(cache);
        if (tags.length === 0) return null;

        for (let i = 0; i < tags.length; i++) {
            const tag = tags[i];
            const segments = tag.includes('/') ? tag.split('/').reverse() : [tag];
            for (let s = 0; s < segments.length; s++) {
                const seg = segments[s].trim();
                if (!seg) continue;

                let base = this._tagBaseCache.get(seg);
                if (base === undefined) {
                    const hit = lookupTagBase(seg);
                    base = hit
                        ? { ...hit, tier: 0.5, isCustom: false, packSource: 'tag-meta' }
                        : null;
                    this._tagBaseCache.set(seg, base);
                }

                if (base) {
                    return applyVarietyRotation(base, itemKey, varietyEnabled, varietySeed);
                }
            }
        }
        return null;
    }
}
