import { IColorfulFoldersPlugin } from '../common/types';
import { safeEscape } from '../common/utils';
import { AnimationClassifier } from './animation/AnimationClassifier';
import { AnimationTemplateFactory } from './animation/AnimationTemplateFactory';
import { AnimationViewportManager } from './animation/AnimationViewportManager';
import { AnimationPlaybackEngine } from './animation/AnimationPlaybackEngine';
import { AnimationDomMounter } from './animation/AnimationDomMounter';
import { RegisteredAnimatedTarget, AnimationPlaybackState, AnimatedIconPlaybackMode, ANIMATION_SELECTORS } from './animation/AnimationTypes';

export type { RegisteredAnimatedTarget } from './animation/AnimationTypes';

/**
 * AnimatedIconService (Facade & Orchestrator)
 *
 * Coordinates the animated icon subsystem across file explorer views and Notebook Navigator.
 * Adheres to Object-Oriented Design (OOP) principles by delegating distinct responsibilities
 * to specialized, highly-cohesive components:
 * - AnimationClassifier: Classification and looping heuristics
 * - AnimationTemplateFactory: Template sanitization, XSS security, and LRU caching
 * - AnimationViewportManager: IntersectionObserver off-screen culling and tab visibility
 * - AnimationPlaybackEngine: Click replay, SMIL syncbase triggers, and Web Animations API
 * - AnimationDomMounter: DOM reconciliation, row state synchronization, and clean injection
 */
export class AnimatedIconService {
    private readonly plugin: IColorfulFoldersPlugin;
    private readonly classifier: AnimationClassifier;
    private readonly templateFactory: AnimationTemplateFactory;
    private readonly viewportManager: AnimationViewportManager;
    private readonly playbackEngine: AnimationPlaybackEngine;
    private readonly domMounter: AnimationDomMounter;

    private _registeredAnimatedTargets = new Map<string, RegisteredAnimatedTarget>();
    private _hasAnimatedCache: boolean | null = null;
    private _lastPlaybackMode: AnimatedIconPlaybackMode | null = null;
    private _lastSpeed: number | null = null;

    constructor(plugin: IColorfulFoldersPlugin) {
        this.plugin = plugin;
        this.classifier = new AnimationClassifier();
        this.templateFactory = new AnimationTemplateFactory();
        this.viewportManager = new AnimationViewportManager(
            this.classifier,
            this.templateFactory,
            () => this.plugin.getOpenDocuments(),
            () => this.getAllNavContainers(),
            (id: string) => this.plugin.iconManager?.getRawIconSvg(id) || '',
            () => this.getPlaybackMode(),
            () => this.getPlaybackSpeed()
        );
        this.playbackEngine = new AnimationPlaybackEngine(
            this.classifier,
            this.templateFactory,
            (id: string) => this.plugin.iconManager?.getRawIconSvg(id) || '',
            () => this.getPlaybackMode(),
            () => this.getPlaybackSpeed()
        );
        this.domMounter = new AnimationDomMounter(this.templateFactory, this.viewportManager, this.classifier);
    }

    public getPlaybackMode(): AnimatedIconPlaybackMode {
        return this.plugin.settings?.animatedIconPlaybackMode ?? 'play-once-on-scroll';
    }

    public getPlaybackSpeed(): number {
        const s = this.plugin.settings?.animationSpeed ?? 0.5;
        return s > 0 ? s : 0.5;
    }

    /**
     * Checks whether an icon SVG contains SMIL animation elements or CSS keyframes.
     */
    public isAnimatedIcon(iconId: string): boolean {
        if (!iconId) return false;
        const raw = this.plugin.iconManager?.getRawIconSvg(iconId);
        return this.classifier.isAnimatedIcon(iconId, raw);
    }

    /**
     * Checks whether an icon SVG relies on SMIL animations (<animate>, <animateTransform>, etc.).
     */
    public isSmilAnimated(iconId: string): boolean {
        if (!iconId) return false;
        const raw = this.plugin.iconManager?.getRawIconSvg(iconId);
        return this.classifier.isSmilAnimated(iconId, raw);
    }

    /**
     * Checks whether an animated icon loops continuously.
     */
    public isLoopingAnimatedIcon(iconId: string): boolean {
        if (!iconId) return false;
        const raw = this.plugin.iconManager?.getRawIconSvg(iconId);
        return this.classifier.isLoopingAnimatedIcon(iconId, raw);
    }

    /**
     * Returns a sanitized, pre-compiled template element for an animated icon.
     */
    public getAnimatedIconElement(iconId: string): HTMLElement | null {
        if (!iconId || !this.isAnimatedIcon(iconId)) return null;
        const raw = this.plugin.iconManager?.getRawIconSvg(iconId);
        if (!raw) return null;
        const mode = this.getPlaybackMode();
        const isLooping = this.isLoopingAnimatedIcon(iconId);
        return this.templateFactory.getTemplate(iconId, raw, isLooping, mode, this.getPlaybackSpeed());
    }

    /**
     * Wakes or restarts SMIL animations when scrolled back into the visible viewport.
     */
    public wakeAnimatedElement(el: HTMLElement): void {
        this.viewportManager.wakeElement(el);
    }

    public observeElement(el: HTMLElement): void {
        this.viewportManager.observe(el);
    }

    public unobserveElement(el: HTMLElement): void {
        this.viewportManager.unobserve(el);
    }

    /**
     * Replays single-shot animated icons upon user interaction.
     */
    public replayAnimatedElement(el: HTMLElement): void {
        const iconId = el.getAttribute('data-icon-id');
        const raw = iconId ? this.plugin.iconManager?.getRawIconSvg(iconId) : undefined;
        this.playbackEngine.replayElement(el, raw);
    }

    /**
     * Finds and replays any non-looping animated icon associated with a specific file or folder path.
     */
    public replayTargetByPath(targetPath: string): void {
        if (!targetPath || !this.hasAnyAnimatedIcons()) return;
        const allContainers = this.getAllNavContainers();
        const safePath = safeEscape(targetPath);

        for (let i = 0; i < allContainers.length; i++) {
            const container = allContainers[i];
            const titleEl = container.querySelector<HTMLElement>(
                `${ANIMATION_SELECTORS.TARGET_ROW_IS}[data-path="${safePath}"]`
            );
            if (!titleEl) continue;

            const liveIcons = titleEl.querySelectorAll<HTMLElement>('.cf-live-animated-icon');
            for (let j = 0; j < liveIcons.length; j++) {
                const liveIcon = liveIcons[j];
                // Zero-reflow check using data-cf-visible set by IntersectionObserver
                if (liveIcon.getAttribute('data-cf-visible') !== 'false') {
                    this.replayAnimatedElement(liveIcon);
                }
            }
        }
    }

    /**
     * Delegated click event listener attached to the global document.
     */
    public handleDelegatedClick = (evt: MouseEvent): void => {
        this.playbackEngine.handleDelegatedClick(evt, this.hasAnyAnimatedIcons());
    };

    /**
     * Registers an animated target from StyleGenerator.
     */
    public registerActiveAnimatedTarget(path: string, iconId: string, state: AnimationPlaybackState = 'both'): void {
        if (!path || !iconId) return;
        let target = this._registeredAnimatedTargets.get(path);
        if (!target) {
            target = {};
            this._registeredAnimatedTargets.set(path, target);
        }
        if (state === 'closed') {
            target.closedIconId = iconId;
        } else if (state === 'open') {
            target.openIconId = iconId;
        } else if (state === 'active') {
            target.activeIconId = iconId;
        } else {
            target.iconId = iconId;
        }
        this._hasAnimatedCache = true;
    }

    /**
     * Clears all registered target configurations.
     */
    public clearRegisteredAnimatedTargets(): void {
        this._registeredAnimatedTargets.clear();
    }

    /**
     * Fast O(1) check if any animated icons are currently configured or in active use.
     */
    public hasAnyAnimatedIcons(): boolean {
        if (this._registeredAnimatedTargets.size > 0) return true;
        if (this._hasAnimatedCache !== null) return this._hasAnimatedCache;

        if (this.plugin.settings?.defaultClosedFolderIcon && this.isAnimatedIcon(this.plugin.settings.defaultClosedFolderIcon)) {
            this._hasAnimatedCache = true;
            return true;
        }
        if (this.plugin.settings?.defaultOpenFolderIcon && this.isAnimatedIcon(this.plugin.settings.defaultOpenFolderIcon)) {
            this._hasAnimatedCache = true;
            return true;
        }

        const customFolderColors = this.plugin.settings?.customFolderColors || {};
        for (const p in customFolderColors) {
            const style = customFolderColors[p];
            if (typeof style === 'object' && style !== null) {
                if ((style.iconId && this.isAnimatedIcon(style.iconId)) ||
                    (style.expandedIconId && this.isAnimatedIcon(style.expandedIconId)) ||
                    (style.activeIconId && this.isAnimatedIcon(style.activeIconId))) {
                    this._hasAnimatedCache = true;
                    return true;
                }
            }
        }

        const customIcons = this.plugin.settings?.customIcons || {};
        for (const p in customIcons) {
            const style = customIcons[p];
            const iconId = typeof style === 'string' ? style : (typeof style === 'object' && style !== null ? (style as { iconId?: string }).iconId : undefined);
            if (iconId && this.isAnimatedIcon(iconId)) {
                this._hasAnimatedCache = true;
                return true;
            }
        }

        this._hasAnimatedCache = false;
        return false;
    }

    /**
     * Reconciles animated icon elements across all visible file explorer views.
     * DOM observers may pass affected subtrees to avoid rescanning the whole vault.
     */
    public syncAnimatedIcons(scopes?: HTMLElement[], forceRemount = false): void {
        if (!this.hasAnyAnimatedIcons()) return;
        const mode = this.getPlaybackMode();
        this.viewportManager.syncPlaybackMode(mode);

        const customFolderColors = this.plugin.settings?.customFolderColors || {};
        const customIcons = this.plugin.settings?.customIcons || {};

        // Zero-allocation fast path: pass registered targets map directly without cloning
        let targetsMap = this._registeredAnimatedTargets;

        if (targetsMap.size === 0) {
            // Fallback path: pre-render scan if no targets registered yet
            const fallbackMap = new Map<string, RegisteredAnimatedTarget>();
            for (const p in customFolderColors) {
                const style = customFolderColors[p];
                if (typeof style === 'object' && style !== null) {
                    const target: RegisteredAnimatedTarget = {};
                    let hasAny = false;
                    if (style.iconId && this.isAnimatedIcon(style.iconId)) {
                        target.closedIconId = style.iconId;
                        hasAny = true;
                    }
                    if (style.expandedIconId && this.isAnimatedIcon(style.expandedIconId)) {
                        target.openIconId = style.expandedIconId;
                        hasAny = true;
                    }
                    if (style.activeIconId && this.isAnimatedIcon(style.activeIconId)) {
                        target.activeIconId = style.activeIconId;
                        hasAny = true;
                    }
                    if (hasAny) {
                        fallbackMap.set(p, target);
                    }
                }
            }
            for (const p in customIcons) {
                const style = customIcons[p];
                const iconId = typeof style === 'string' ? style : (typeof style === 'object' && style !== null ? (style as { iconId?: string }).iconId : undefined);
                if (iconId && this.isAnimatedIcon(iconId)) {
                    let target = fallbackMap.get(p);
                    if (!target) {
                        target = { iconId };
                        fallbackMap.set(p, target);
                    } else {
                        target.iconId = iconId;
                    }
                }
            }
            targetsMap = fallbackMap;
        }

        if (targetsMap.size === 0) return;
        if (scopes && scopes.length === 0) return;

        const containers = scopes || this.getAllNavContainers();
        this.domMounter.reconcile(
            containers,
            targetsMap,
            customFolderColors,
            customIcons,
            (id: string) => this.plugin.iconManager?.getRawIconSvg(id) || '',
            scopes !== undefined,
            mode,
            forceRemount,
            this.getPlaybackSpeed()
        );
    }

    /**
     * Synchronizes animation settings (e.g. speed factor and playback mode) to CSS custom properties and live DOM.
     */
    public syncSettings(): void {
        const speed = this.getPlaybackSpeed();
        const mode = this.getPlaybackMode();
        this.viewportManager.syncSpeed(speed);
        this.viewportManager.syncPlaybackMode(mode);

        if ((this._lastPlaybackMode !== null && this._lastPlaybackMode !== mode) ||
            (this._lastSpeed !== null && this._lastSpeed !== speed)) {
            this.syncAnimatedIcons(undefined, true);
        }
        this._lastPlaybackMode = mode;
        this._lastSpeed = speed;
    }

    /**
     * Removes all live animated icon DOM elements.
     */
    public clearAllLiveAnimatedIconsFromDom(): void {
        const containers = this.getAllNavContainers();
        this.domMounter.cleanAllLiveIcons(containers);
    }

    /**
     * Retrieves all native file explorer containers, plus Notebook Navigator containers if enabled.
     */
    public getAllNavContainers(): HTMLElement[] {
        const containers = [...this.plugin.getAllExplorerContainers()];
        if (this.plugin.settings?.notebookNavigatorSupport && this.plugin.app?.workspace) {
            this.plugin.app.workspace.iterateAllLeaves((leaf) => {
                if (!leaf || !leaf.view) return;
                const view = leaf.view as unknown as { getViewType?: () => string; containerEl?: HTMLElement };
                if (typeof view.getViewType === 'function' && view.getViewType() === 'notebook-navigator') {
                    if (view.containerEl && !containers.includes(view.containerEl)) {
                        containers.push(view.containerEl);
                    }
                }
            });
        }
        return containers;
    }

    /**
     * Invalidates cached templates and animation flags when custom icons or styles change.
     */
    public invalidateCache(iconId?: string): void {
        this._hasAnimatedCache = null;
        this.classifier.clearCache(iconId);
        this.templateFactory.clearCache(iconId);
    }

    /**
     * Clean teardown when plugin is disabled or unloaded.
     */
    public destroy(): void {
        this.viewportManager.destroy();
        this.clearAllLiveAnimatedIconsFromDom();
        this._registeredAnimatedTargets.clear();
        this.invalidateCache();
    }
}
