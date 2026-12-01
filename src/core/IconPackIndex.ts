import { PACK_PRIORITY, DEFAULT_ICON_PACK_ORDER } from '../common/constants';
import { extractCoreIconKeyword } from '../common/utils';
import { LRUCache } from '../common/LRUCache';

const PACK_PRIORITY_ENTRIES = Object.entries(PACK_PRIORITY);
const FUZZY_WORD_SPLIT_RE = /[-_: ]+/;

interface FuzzyEntry {
    key: string;
    lower: string;
    core: string;
    noPrefix: string;
    words: Set<string>;
}

export class IconPackIndex {
    public static readonly ALPHA_REGEX = /[a-zA-Z]/;
    private exactMap = new Map<string, string>();
    private coreMap = new Map<string, string>();
    private suffixMap = new Map<string, string>();
    private allKeys: string[] = [];
    private fuzzyEntries: FuzzyEntry[] = [];
    private _fuzzyCache = new LRUCache<string, string | null>(512);
    private _levPrev = new Int32Array(128);
    private _levCurr = new Int32Array(128);
    private isBuilt = false;
    private _localRef: Record<string, string | null> | undefined = undefined;
    private _customRef: Record<string, string> | undefined = undefined;
    private _localCount = -1;
    private _customCount = -1;
    private _priorityOrder: string[] = DEFAULT_ICON_PACK_ORDER;
    private _effectiveOrder: string[] = DEFAULT_ICON_PACK_ORDER;
    private _priorityOrderKey: string = '';
    private _wideAutoIcons: boolean = false;

    public static getPackPrefix(id: string): string {
        if (!id) return 'custom';
        const lower = id.toLowerCase();
        if (lower.startsWith('line-md-') || lower.startsWith('line-md:') || lower.startsWith('line-md_') || lower.startsWith('linemd-')) return 'line-md';
        if (lower.startsWith('meteocons-') || lower.startsWith('meteocons:') || lower.startsWith('meteocons_')) return 'meteocons';
        if (lower.startsWith('generative-') || lower.startsWith('generative:') || lower.startsWith('generative_')) return 'generative';
        if (lower.startsWith('useanimations-') || lower.startsWith('useanimations:') || lower.startsWith('useanimations_') || lower.startsWith('ua-')) return 'useanimations';
        if (lower.startsWith('fa-solid-')) return 'fa-solid';
        if (lower.startsWith('fa-regular-')) return 'fa-regular';
        if (lower.startsWith('simple-icons-') || lower.startsWith('simple-') || lower.startsWith('si-')) return 'simple-icons';
        if (lower.startsWith('bootstrap-') || lower.startsWith('bi-') || lower.startsWith('bi:')) return 'bi';
        if (lower.startsWith('tabler-') || lower.startsWith('tb-')) return 'tabler';
        if (lower.startsWith('remix-') || lower.startsWith('ri-')) return 'remix';
        if (lower.startsWith('octicon-') || lower.startsWith('octicons-')) return 'octicon';
        if (lower.startsWith('feather-')) return 'feather';
        if (lower.startsWith('boxicons-') || lower.startsWith('bx-')) return 'bx';
        if (lower.startsWith('rpg-awesome-') || lower.startsWith('ra-')) return 'ra';
        if (lower.startsWith('lucide-')) return 'lucide';
        const parts = id.split(/[-_:]/);
        return parts.length > 1 ? parts[0].toLowerCase() : 'custom';
    }

    public static matchesPackId(iconKey: string, packId: string): boolean {
        if (!iconKey) return false;
        const lower = iconKey.toLowerCase();
        if (packId === 'custom') return lower.startsWith('custom-');
        if (packId === 'emoji') return !IconPackIndex.ALPHA_REGEX.test(iconKey);
        if (packId === 'line-md' || packId === 'linemd' || packId === 'line-icons' || packId === 'animated') return lower.startsWith('line-md-') || lower.startsWith('line-md:') || lower.startsWith('line-md_') || lower.startsWith('linemd-');
        if (packId === 'meteocons' || packId === 'weather') return lower.startsWith('meteocons-') || lower.startsWith('meteocons:') || lower.startsWith('meteocons_');
        if (packId === 'generative' || packId === 'generative-icons') return lower.startsWith('generative-') || lower.startsWith('generative:') || lower.startsWith('generative_');
        if (packId === 'useanimations' || packId === 'ua') return lower.startsWith('useanimations-') || lower.startsWith('useanimations:') || lower.startsWith('useanimations_') || lower.startsWith('ua-');
        if (packId === 'bootstrap' || packId === 'bi') return lower.startsWith('bi-') || lower.startsWith('bootstrap-') || lower.startsWith('bi:');
        if (packId === 'simple-icons' || packId === 'simple' || packId === 'si') return lower.startsWith('simple-') || lower.startsWith('si-') || lower.startsWith('simple-icons-');
        if (packId === 'tabler' || packId === 'tb') return lower.startsWith('tb-') || lower.startsWith('tabler-');
        if (packId === 'remix' || packId === 'ri') return lower.startsWith('ri-') || lower.startsWith('remix-');
        if (packId === 'font-awesome' || packId === 'fa' || packId === 'fa-solid' || packId === 'fa-regular') return lower.startsWith('fa-') || lower.startsWith('fas-') || lower.startsWith('fab-') || lower.startsWith('far-') || lower.includes('font-awesome');
        if (packId === 'material' || packId === 'mdi') return lower.startsWith('mdi-') || lower.includes('material');
        if (packId === 'feather') return lower.startsWith('feather-');
        if (packId === 'rpg-awesome' || packId === 'ra') return lower.startsWith('ra-') || lower.includes('rpg-awesome');
        if (packId === 'boxicons' || packId === 'bx') return lower.startsWith('bx-') || lower.includes('boxicons');
        if (packId === 'octicons' || packId === 'octicon') return lower.startsWith('octicon-');
        if (packId === 'lucide') {
            if (lower.startsWith('lucide-')) return true;
            const isOtherPack = lower.startsWith('bi-') || lower.startsWith('fa-') || lower.startsWith('fas-') ||
                lower.startsWith('far-') || lower.startsWith('fab-') || lower.startsWith('tb-') ||
                lower.startsWith('tabler-') || lower.startsWith('ri-') || lower.startsWith('remix-') ||
                lower.startsWith('simple-') || lower.startsWith('si-') || lower.startsWith('mdi-') ||
                lower.startsWith('feather-') || lower.startsWith('custom-') || lower.startsWith('line-md-') || lower.startsWith('meteocons-') || lower.startsWith('generative-') || lower.startsWith('useanimations-') || lower.startsWith('ua-') ||
                lower.startsWith('ra-') || lower.startsWith('bx-') || lower.startsWith('octicon-');
            return !isOtherPack && IconPackIndex.ALPHA_REGEX.test(iconKey);
        }
        return false;
    }

    public matchesPackId(iconKey: string, packId: string): boolean {
        return IconPackIndex.matchesPackId(iconKey, packId);
    }

    private getPackPriority(iconKey: string): number {
        const lower = iconKey.toLowerCase();
        const userOrder = this._effectiveOrder;
        for (let i = 0; i < userOrder.length; i++) {
            if (this.matchesPackId(lower, userOrder[i])) {
                return (userOrder.length - i) * 100;
            }
        }
        for (let i = 0; i < PACK_PRIORITY_ENTRIES.length; i++) {
            const [pack, prio] = PACK_PRIORITY_ENTRIES[i];
            if (lower.startsWith(pack) || lower.includes(`-${pack}-`) || lower.includes(`/${pack}/`)) {
                return prio;
            }
        }
        return 10;
    }

    public build(
        localIcons: Record<string, string | null> | undefined,
        customIcons: Record<string, string> | undefined,
        priorityOrder: string[] = DEFAULT_ICON_PACK_ORDER,
        wideAutoIcons: boolean = false
    ) {
        const localCount = localIcons ? Object.keys(localIcons).length : 0;
        const customCount = customIcons ? Object.keys(customIcons).length : 0;
        const orderKey = (priorityOrder || []).join(',');

        if (
            this.isBuilt &&
            this._localRef === localIcons &&
            this._customRef === customIcons &&
            this._localCount === localCount &&
            this._customCount === customCount &&
            this._priorityOrderKey === orderKey &&
            this._wideAutoIcons === wideAutoIcons
        ) {
            return; // No change — skip rebuild
        }

        this._priorityOrder = priorityOrder;
        this._priorityOrderKey = orderKey;
        this._wideAutoIcons = wideAutoIcons;

        let effective = [...(priorityOrder || DEFAULT_ICON_PACK_ORDER)];
        if (wideAutoIcons) {
            effective = effective.filter(p => p !== 'emoji').concat(['emoji']);
        }
        this._effectiveOrder = effective;

        this._localRef = localIcons;
        this._customRef = customIcons;
        this._localCount = localCount;
        this._customCount = customCount;

        this.exactMap.clear();
        this.coreMap.clear();
        this.suffixMap.clear();
        this.allKeys = [];
        this.fuzzyEntries = [];
        this._fuzzyCache.clear();

        const exactPrio = new Map<string, number>();
        const corePrio = new Map<string, number>();
        const suffixPrio = new Map<string, number>();

        const addIconKey = (key: string, value: string) => {
            const lKey = key.toLowerCase();
            this.allKeys.push(value);
            const valLower = value.toLowerCase();
            const { noPrefix, core } = extractCoreIconKeyword(lKey);
            const valExtracted = valLower === lKey ? { noPrefix, core } : extractCoreIconKeyword(valLower);

            this.fuzzyEntries.push({
                key: value,
                lower: valLower,
                core: valExtracted.core,
                noPrefix: valExtracted.noPrefix,
                words: new Set(valLower.split(FUZZY_WORD_SPLIT_RE)),
            });

            const newPrio = this.getPackPriority(value);

            if (!this.exactMap.has(lKey)) {
                this.exactMap.set(lKey, value);
                exactPrio.set(lKey, newPrio);
            }

            if (noPrefix) {
                const existingPrio = exactPrio.get(noPrefix);
                if (existingPrio === undefined || newPrio > existingPrio) {
                    this.exactMap.set(noPrefix, value);
                    exactPrio.set(noPrefix, newPrio);
                }
            }

            if (core) {
                const existingPrio = corePrio.get(core);
                if (existingPrio === undefined || newPrio > existingPrio) {
                    this.coreMap.set(core, value);
                    corePrio.set(core, newPrio);
                }
            }

            const lastDash = lKey.lastIndexOf('-');
            const lastSlash = lKey.lastIndexOf('/');
            const splitIdx = Math.max(lastDash, lastSlash);
            if (splitIdx > 0 && splitIdx < lKey.length - 1) {
                const suffix = lKey.substring(splitIdx + 1);
                const existingPrio = suffixPrio.get(suffix);
                if (existingPrio === undefined || newPrio > existingPrio) {
                    this.suffixMap.set(suffix, value);
                    suffixPrio.set(suffix, newPrio);
                }
            }
        };

        if (customIcons) {
            const customKeys = Object.keys(customIcons).sort();
            for (let i = 0; i < customKeys.length; i++) {
                const key = customKeys[i];
                addIconKey(key, key);
            }
        }

        if (localIcons) {
            const localKeys = Object.keys(localIcons).sort();
            for (let i = 0; i < localKeys.length; i++) {
                const key = localKeys[i];
                if (localIcons[key]) {
                    addIconKey(key, key);
                }
            }
        }

        this.isBuilt = true;
    }

    public findIcon(searchKey: string): string | null {
        if (!this.isBuilt) return null;
        const s = searchKey.toLowerCase().replace(/[\s_:]+/g, '-').replace(/\//g, '-');
        const { noPrefix, core } = extractCoreIconKeyword(s);

        // 1. Exact match
        if (this.exactMap.has(s)) return this.exactMap.get(s) || null;
        if (noPrefix && this.exactMap.has(noPrefix)) return this.exactMap.get(noPrefix) || null;
        if (core && this.exactMap.has(core)) return this.exactMap.get(core) || null;

        // 2. Core Keyword match (handles prefix + variant suffix combinations like ri-server-line or tb-server-2)
        if (core && this.coreMap.has(core)) {
            return this.coreMap.get(core) || null;
        }

        if (noPrefix && this.coreMap.has(noPrefix)) {
            return this.coreMap.get(noPrefix) || null;
        }

        // 3. Fallback suffix map lookup
        if (core && this.suffixMap.has(core)) {
            return this.suffixMap.get(core) || null;
        }
        if (noPrefix && this.suffixMap.has(noPrefix)) {
            return this.suffixMap.get(noPrefix) || null;
        }
        if (this.suffixMap.has(s)) {
            return this.suffixMap.get(s) || null;
        }

        return null;
    }

    public searchFuzzy(searchKey: string, options?: { threshold?: number }): string | null {
        if (!this.isBuilt || !searchKey) return null;

        // Fast-path: O(1) exact or core keyword match
        const exact = this.findIcon(searchKey);
        if (exact) return exact;

        if (searchKey.length < 3) return null;

        const threshold = options?.threshold ?? 0.8;
        const normKey = searchKey.toLowerCase().trim();
        const cacheKey = `${normKey}:${threshold}`;
        const cached = this._fuzzyCache.get(cacheKey);
        if (cached !== undefined) return cached;

        const maxLenDiffRatio = 1 - threshold;
        const lenA = normKey.length;
        const { core: coreA, noPrefix: npA } = extractCoreIconKeyword(normKey);

        let bestMatch: string | null = null;
        let bestScore = 0;

        const entries = this.fuzzyEntries;
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            const candidateLower = entry.lower;
            const lenB = candidateLower.length;
            const maxLen = lenA > lenB ? lenA : lenB;

            // Length-difference pruning
            if (Math.abs(lenA - lenB) / maxLen > maxLenDiffRatio) {
                continue;
            }

            const minThreshold = bestScore > threshold ? bestScore : threshold;
            const maxAllowedDist = Math.floor(maxLen * (1 - minThreshold));

            const score = this.calculateSimilarityFast(normKey, coreA, npA, entry, maxLen, maxAllowedDist);
            if (score >= threshold && score > bestScore) {
                bestScore = score;
                bestMatch = entry.key;
                if (bestScore >= 0.95) break; // Early termination on near-exact match
            }
        }

        this._fuzzyCache.set(cacheKey, bestMatch);
        return bestMatch;
    }

    private calculateSimilarityFast(
        a: string,
        coreA: string,
        npA: string,
        entry: FuzzyEntry,
        maxLen: number,
        maxAllowedDist: number
    ): number {
        const b = entry.lower;
        if (a === b) return 1.0;
        if (!a || !b) return 0;

        if (coreA && entry.core && coreA === entry.core) return 0.95;
        if (npA && entry.noPrefix && npA === entry.noPrefix) return 0.95;

        // Word boundary / prefix alignment check
        if (b.startsWith(a) || a.startsWith(b) || entry.words.has(a)) {
            const minLen = a.length < b.length ? a.length : b.length;
            if (minLen >= 4) return 0.85;
        }

        const dist = this.levenshteinDistance(a, b, maxAllowedDist);
        if (dist > maxAllowedDist) return 0;
        return maxLen === 0 ? 1 : 1 - dist / maxLen;
    }

    private levenshteinDistance(a: string, b: string, maxDist = Infinity): number {
        if (a === b) return 0;
        const lenA = a.length;
        const lenB = b.length;
        if (lenA === 0) return lenB;
        if (lenB === 0) return lenA;
        if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;

        if (this._levPrev.length <= lenB) {
            const newSize = Math.max(lenB + 1, this._levPrev.length * 2);
            this._levPrev = new Int32Array(newSize);
            this._levCurr = new Int32Array(newSize);
        }

        let prev = this._levPrev;
        let curr = this._levCurr;

        for (let j = 0; j <= lenB; j++) prev[j] = j;

        for (let i = 1; i <= lenA; i++) {
            curr[0] = i;
            let rowMin = i;
            const charA = a.charCodeAt(i - 1);
            for (let j = 1; j <= lenB; j++) {
                const cost = charA === b.charCodeAt(j - 1) ? 0 : 1;
                const del = prev[j] + 1;
                const ins = curr[j - 1] + 1;
                const sub = prev[j - 1] + cost;
                const v = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
                curr[j] = v;
                if (v < rowMin) rowMin = v;
            }
            if (rowMin > maxDist) return maxDist + 1;
            const temp = prev;
            prev = curr;
            curr = temp;
        }
        return prev[lenB];
    }

    public getIsBuilt(): boolean {
        return this.isBuilt;
    }

    public invalidate() {
        this.isBuilt = false;
        this._localRef = undefined;
        this._customRef = undefined;
        this._localCount = -1;
        this._customCount = -1;
        this.exactMap.clear();
        this.coreMap.clear();
        this.suffixMap.clear();
        this.allKeys = [];
    }
}
