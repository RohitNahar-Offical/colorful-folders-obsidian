const DATA_PATH_ATTRIBUTE = /\[data-path="(?:\\.|[^"\\])*"\]/;

/**
 * Factors repeated path attributes into :is() without changing selector meaning
 * or specificity. Chunking still happens before this compaction.
 */
function compactPathSelectors(selectors: string[]): string[] {
    if (selectors.length < 2) return selectors;

    const groups = new Map<string, { prefix: string; suffix: string; attributes: string[] }>();
    const passthrough: string[] = [];

    for (let i = 0; i < selectors.length; i++) {
        const selector = selectors[i];
        if (selector.indexOf('[data-path="') === -1) {
            passthrough.push(selector);
            continue;
        }
        const match = DATA_PATH_ATTRIBUTE.exec(selector);
        if (!match) {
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

    for (const group of groups.values()) {
        if (group.attributes.length === 1) {
            passthrough.push(`${group.prefix}${group.attributes[0]}${group.suffix}`);
        } else {
            passthrough.push(`${group.prefix}:is(${group.attributes.join(', ')})${group.suffix}`);
        }
    }
    return passthrough;
}

export class CssGrouper {
    private groups = new Map<string, { body: string, selectors: Set<string> }>();
    private rawBlocks: string[] = [];

    /**
     * Returns true if a group with the given signatureKey already exists.
     */
    has(signatureKey: string): boolean {
        return this.groups.has(signatureKey);
    }

    /**
     * Add selectors to a specific CSS body block, constructing the CSS body lazily
     * only on the first occurrence of `signatureKey`.
     */
    addLazy(signatureKey: string, selectors: string[], buildBody: () => string) {
        if (!signatureKey) return;
        let existing = this.groups.get(signatureKey);
        if (!existing) {
            const body = buildBody();
            if (!body) return;
            existing = { body, selectors: new Set<string>() };
            this.groups.set(signatureKey, existing);
        }
        for (let i = 0; i < selectors.length; i++) {
            existing.selectors.add(selectors[i]);
        }
    }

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
            const total = group.selectors.size;
            if (total === 0) continue;
            // Chunk selectors into groups of 500 to avoid any browser selector limit edge cases
            if (total <= chunkSize) {
                const selectorArray = Array.from(group.selectors);
                chunks.push(`${compactPathSelectors(selectorArray).join(',\n')} {\n${group.body}\n}`);
            } else {
                let chunk: string[] = [];
                for (const sel of group.selectors) {
                    chunk.push(sel);
                    if (chunk.length === chunkSize) {
                        chunks.push(`${compactPathSelectors(chunk).join(',\n')} {\n${group.body}\n}`);
                        chunk = [];
                    }
                }
                if (chunk.length > 0) {
                    chunks.push(`${compactPathSelectors(chunk).join(',\n')} {\n${group.body}\n}`);
                }
            }
        }
        return chunks.join('\n\n');
    }
}
