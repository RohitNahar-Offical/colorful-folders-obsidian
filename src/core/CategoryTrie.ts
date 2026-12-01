import { AutoIconData } from '../common/types';
import { LRUCache } from '../common/LRUCache';

interface TrieNode {
    children: Map<string, TrieNode>;
    categories: AutoIconData[];
    lastCat?: AutoIconData;
}

function createTrieNode(): TrieNode {
    return { children: new Map(), categories: [] };
}

const WORD_SPLIT_REGEX = /[^\p{L}\p{N}]+/gu;
const WORD_EXTRACT_REGEX = /[\p{L}\p{N}]+/gu;
const STOP_WORDS = new Set(['or', 'and', 'in', 'of', 'to', 'for']);

export class CategoryTrie {
    private root: TrieNode = createTrieNode();
    private fallbackCategories: AutoIconData[] = [];
    private _lookupCache = new LRUCache<string, AutoIconData[]>(512);

    public build(categories: AutoIconData[]) {
        this.root = createTrieNode();
        this.fallbackCategories = [];
        this._lookupCache.clear();

        // Pre-sort categories by descending priority so Trie nodes inherit priority order
        const sortedCategories = [...categories].sort((a, b) => (b.priority || 0) - (a.priority || 0));

        for (let ci = 0; ci < sortedCategories.length; ci++) {
            const cat = sortedCategories[ci];
            const source = cat.rex.source.toLowerCase();
            let isLiteralInserted = false;

            // Handle numeric / digit regex patterns
            if (source.includes('\\d') || source.includes('0-9') || source.includes('19|20')) {
                for (let d = 0; d <= 9; d++) {
                    this.insertWord(String(d), cat);
                }
                isLiteralInserted = true;
            }

            // Extract literal word tokens (e.g., from "journal|daily|notes" or CJK categories)
            const wordTokens = source.match(WORD_EXTRACT_REGEX);
            if (wordTokens && wordTokens.length > 0 && !source.startsWith('.') && !source.startsWith('\\')) {
                for (let wi = 0; wi < wordTokens.length; wi++) {
                    const word = wordTokens[wi];
                    if (word.length >= 2 && !STOP_WORDS.has(word)) {
                        this.insertWord(word, cat);
                        isLiteralInserted = true;
                    }
                }
            }

            if (!isLiteralInserted) {
                this.fallbackCategories.push(cat);
            }
        }
    }

    private insertWord(word: string, cat: AutoIconData) {
        let node = this.root;
        for (let i = 0; i < word.length; i++) {
            const ch = word.charAt(i);
            let child = node.children.get(ch);
            if (!child) {
                child = createTrieNode();
                node.children.set(ch, child);
            }
            node = child;
            // Categories are processed contiguously in build(), so lastCat gives O(1) dedup
            if (node.lastCat !== cat) {
                node.lastCat = cat;
                node.categories.push(cat);
            }
        }
    }

    public lookup(name: string): AutoIconData[] {
        if (!name) return this.fallbackCategories;

        const key = name.toLowerCase();
        const cached = this._lookupCache.get(key);
        if (cached !== undefined) return cached;

        const words = key.split(WORD_SPLIT_REGEX);
        const matchedSet = new Set<AutoIconData>();

        for (let wi = 0; wi < words.length; wi++) {
            const word = words[wi];
            if (!word) continue;
            let node = this.root;
            for (let i = 0; i < word.length; i++) {
                const nextNode = node.children.get(word.charAt(i));
                if (!nextNode) break;
                node = nextNode;
                const cats = node.categories;
                for (let k = 0; k < cats.length; k++) {
                    matchedSet.add(cats[k]);
                }
            }
        }

        const results = Array.from(matchedSet);
        const fbList = this.fallbackCategories;
        for (let fi = 0; fi < fbList.length; fi++) {
            const fb = fbList[fi];
            if (!matchedSet.has(fb)) {
                results.push(fb);
            }
        }

        this._lookupCache.set(key, results);
        return results;
    }
}
