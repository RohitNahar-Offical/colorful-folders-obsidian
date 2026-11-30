const DATA_PATH_ATTRIBUTE = /\[data-path="(?:\\.|[^"\\])*"\]/;

/**
 * Factors repeated path attributes into :is() without changing selector meaning
 * or specificity. Chunking still happens before this compaction.
 */
function compactPathSelectors(selectors: string[]): string[] {
    if (selectors.length < 2) return selectors;

    const groups = new Map<string, { prefix: string; suffix: string; attributes: string[] }>();
    const passthrough: string[] = [];

    for (const selector of selectors) {
        const match = selector.match(DATA_PATH_ATTRIBUTE);
        if (!match || match.index === undefined) {
            passthrough.push(selector);
            continue;
        }

        const prefix = selector.slice(0, match.index);
        const suffix = selector.slice(match.index + match[0].length);
        const key = `${prefix}\u0000${suffix}`;
        let group = groups.get(key);
        if (!group) {
            group = { prefix, suffix, attributes: [] };
            groups.set(key, group);
        }
        group.attributes.push(match[0]);
    }

    const compacted: string[] = [];
    for (const group of groups.values()) {
        if (group.attributes.length === 1) {
            compacted.push(`${group.prefix}${group.attributes[0]}${group.suffix}`);
        } else {
            compacted.push(`${group.prefix}:is(${group.attributes.join(', ')})${group.suffix}`);
        }
    }
    return [...passthrough, ...compacted];
}

export class CssGrouper {
    private groups = new Map<string, { body: string, selectors: Set<string> }>();
    private rawBlocks: string[] = [];

    /**
     * Add selectors to a specific CSS body block, grouped by a fast signature key.
     * @param cssBody The CSS rules without the enclosing braces.
     * @param selectors An array of CSS selectors.
     * @param signatureKey A fast, short string to use as the Map key (bypasses heavy string hashing).
     */
    add(cssBody: string, selectors: string[], signatureKey?: string) {
        const key = signatureKey ?? cssBody;
        if (!key) return;
        
        let existing = this.groups.get(key);
        if (!existing) {
            existing = { body: cssBody, selectors: new Set<string>() };
            this.groups.set(key, existing);
        }
        for (let i = 0; i < selectors.length; i++) {
            existing.selectors.add(selectors[i]);
        }
    }

    /**
     * Add a raw, pre-formatted CSS block that cannot be grouped (e.g. completely unique rules).
     */
    addRaw(cssBlock: string) {
        this.rawBlocks.push(cssBlock);
    }

    /**
     * Build the final compacted CSS string.
     */
    build(): string {
        const chunks: string[] = [...this.rawBlocks];
        const chunkSize = 500;
        for (const group of this.groups.values()) {
            const selectorArray = Array.from(group.selectors);
            if (selectorArray.length === 0) continue;
            // Chunk selectors into groups of 500 to avoid any browser selector limit edge cases
            if (selectorArray.length <= chunkSize) {
                chunks.push(`${compactPathSelectors(selectorArray).join(',\n')} {\n${group.body}\n}`);
            } else {
                for (let i = 0; i < selectorArray.length; i += chunkSize) {
                    const chunk = selectorArray.slice(i, i + chunkSize);
                    chunks.push(`${compactPathSelectors(chunk).join(',\n')} {\n${group.body}\n}`);
                }
            }
        }
        return chunks.join('\n\n');
    }
}
