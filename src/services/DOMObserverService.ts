import { IColorfulFoldersPlugin } from '../common/types';

function isDividerOrAnimatedNode(node: Node): boolean {
    if (node.nodeType === 1) {
        const el = node as HTMLElement;
        if (el.classList?.contains('cf-interactive-divider') || el.classList?.contains('cf-live-animated-icon')) return true;
        if (el.classList?.contains('tree-item') || el.classList?.contains('nav-file') || el.classList?.contains('nav-folder')) {
            return false;
        }
        return !!el.querySelector?.('.cf-interactive-divider, .cf-live-animated-icon');
    }
    return false;
}

export class DOMObserverService {
    plugin: IColorfulFoldersPlugin;
    public dividerObserver: MutationObserver | null = null;
    private isScrolling = false;
    public isScrollingPublic = false;
    private scrollTimeout: number | null = null;

    constructor(plugin: IColorfulFoldersPlugin) {
        this.plugin = plugin;
    }

    /**
     * Efficiently stamps data-tag-name on Tag Pane tree items using Obsidian's in-memory tagDoms dictionary.
     * Runs in O(T) without DOM querying or main thread blocking.
     */
    public syncTagPaneDataset(): void {
        const hasRules = Boolean(this.plugin.settings.tagSyncRules && this.plugin.settings.tagSyncRules.trim().length > 0);
        const tagPaneEnabled = this.plugin.settings.tagPaneSyncEnabled !== false;
        if (!tagPaneEnabled) return;
        if (!this.plugin.settings.tagSyncEnabled && !hasRules && !this.plugin.settings.tagSyncMatchFolders) return;

        const leaves = this.plugin.app.workspace.getLeavesOfType('tag');
        for (let i = 0, len = leaves.length; i < len; i++) {
            const view = leaves[i].view as unknown as { tagDoms?: Record<string, { selfEl?: HTMLElement }> };
            const tagDoms = view?.tagDoms;
            if (tagDoms) {
                for (const tag in tagDoms) {
                    const dom = tagDoms[tag];
                    if (dom?.selfEl && !dom.selfEl.hasAttribute('data-tag-name')) {
                        const cleanTag = tag.replace(/^#+/, '').trim().toLowerCase();
                        dom.selfEl.setAttribute('data-tag-name', cleanTag);
                    }
                }
            }
        }
    }

    private pendingSyncFrame: number | null = null;
    private pendingAnimatedScopes = new Set<HTMLElement>();

    public hasAnyAnimatedIcons(): boolean {
        return !!this.plugin.animatedIconService?.hasAnyAnimatedIcons();
    }

    public syncAnimatedIcons(scopes?: HTMLElement[]): void {
        this.plugin.animatedIconService?.syncAnimatedIcons(scopes);
    }

    initDividerObserver() {
        if (this.plugin.isDragging) return;
        const hasDividers = !!this.plugin.dividerManager?.hasAnyDividers();
        const hasAnimated = this.hasAnyAnimatedIcons();
        if (!hasDividers && !hasAnimated) {
            this.disposeDividerObserver();
            return;
        }

        if (this.dividerObserver) {
            this.dividerObserver.disconnect();
        }

        const allContainers = hasAnimated
            ? (this.plugin.animatedIconService?.getAllNavContainers() || this.plugin.getAllExplorerContainers())
            : this.plugin.getAllExplorerContainers();
        if (allContainers.length === 0) return;

        allContainers.forEach((container) => {
            if (
                (container as HTMLElement & { cfHasScrollListener?: boolean })
                  .cfHasScrollListener
            )
                return;
            (container as HTMLElement & { cfHasScrollListener?: boolean }).cfHasScrollListener = true;

            container.addEventListener('scroll', this.handleScroll, { passive: true });
        });

        this.dividerObserver = new MutationObserver((mutations) => {
            if (this.plugin.isSyncingDividers || this.isScrolling || this.plugin.isDragging) return;

            let hasRelevantChange = false;
            const trackAnimatedScopes = this.hasAnyAnimatedIcons();
            for (let mi = 0; mi < mutations.length; mi++) {
                const m = mutations[mi];
                if (m.type !== 'childList') continue;

                const targetEl = m.target as HTMLElement;
                if (hasRelevantChange && (!trackAnimatedScopes || !targetEl || targetEl.nodeType !== 1 || this.pendingAnimatedScopes.has(targetEl))) {
                    if (!trackAnimatedScopes) break;
                    continue;
                }

                if (targetEl && (targetEl.classList?.contains('cf-interactive-divider') || targetEl.classList?.contains('cf-live-animated-icon') || !!targetEl.closest?.('.cf-interactive-divider'))) {
                    continue;
                }

                const addedLen = m.addedNodes.length;
                const removedLen = m.removedNodes.length;
                if (addedLen === 0 && removedLen === 0) continue;

                let allNodesAreDividers = true;
                for (let i = 0; i < addedLen; i++) {
                    if (!isDividerOrAnimatedNode(m.addedNodes[i])) {
                        allNodesAreDividers = false;
                        break;
                    }
                }
                if (allNodesAreDividers) {
                    for (let i = 0; i < removedLen; i++) {
                        if (!isDividerOrAnimatedNode(m.removedNodes[i])) {
                            allNodesAreDividers = false;
                            break;
                        }
                    }
                }

                if (allNodesAreDividers) continue;

                hasRelevantChange = true;
                if (trackAnimatedScopes && targetEl?.nodeType === 1) {
                    this.pendingAnimatedScopes.add(targetEl);
                } else if (!trackAnimatedScopes) {
                    break;
                }
            }

            if (hasRelevantChange && this.pendingSyncFrame === null) {
                this.pendingSyncFrame = window.requestAnimationFrame(() => {
                    this.pendingSyncFrame = null;
                    if (this.plugin.isSyncingDividers || this.isScrolling || this.plugin.isDragging) return;
                    if (this.plugin.dividerManager?.hasAnyDividers()) {
                        this.plugin.dividerManager.syncDividers();
                    }
                    if (this.pendingAnimatedScopes.size > 0 && this.hasAnyAnimatedIcons()) {
                        const scopes = Array.from(this.pendingAnimatedScopes).filter((scope) => scope.isConnected);
                        this.pendingAnimatedScopes.clear();
                        if (scopes.length > 0) this.syncAnimatedIcons(scopes);
                    } else {
                        this.pendingAnimatedScopes.clear();
                    }
                });
            }
        });

        allContainers.forEach((container) => {
            this.dividerObserver?.observe(container, {
                childList: true,
                subtree: true
            });
        });
    }

    handleScroll = (e: Event) => {
        const container = e.currentTarget as HTMLElement;
        const doc = container.ownerDocument;
        const win = doc.defaultView || window;
        if (!this.isScrolling) {
            this.isScrolling = true;
            this.isScrollingPublic = true;
        }
        if (this.scrollTimeout !== null) {
            win.clearTimeout(this.scrollTimeout);
        }
        this.scrollTimeout = win.setTimeout(() => {
            this.isScrolling = false;
            this.isScrollingPublic = false;
            this.scrollTimeout = null;
            if (this.hasAnyAnimatedIcons()) {
                this.syncAnimatedIcons();
            }
        }, 120);
    };

    disposeDividerObserver() {
        if (this.pendingSyncFrame !== null) {
            window.cancelAnimationFrame(this.pendingSyncFrame);
            this.pendingSyncFrame = null;
        }
        this.pendingAnimatedScopes.clear();
        if (this.dividerObserver) {
            this.dividerObserver.disconnect();
            this.dividerObserver = null;
        }
    }

    destroy() {
        this.disposeDividerObserver();

        const allContainers = this.plugin.animatedIconService?.getAllNavContainers() || this.plugin.getAllExplorerContainers();
        allContainers.forEach((container) => {
            container.removeEventListener("scroll", this.handleScroll);
            delete (container as HTMLElement & { cfHasScrollListener?: boolean }).cfHasScrollListener;
        });

        if (this.scrollTimeout) {
            window.clearTimeout(this.scrollTimeout);
            this.scrollTimeout = null;
        }
    }
}
