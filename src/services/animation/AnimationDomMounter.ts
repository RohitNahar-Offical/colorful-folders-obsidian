import { safeEscape } from '../../common/utils';
import { AnimationClassifier } from './AnimationClassifier';
import { AnimationTemplateFactory } from './AnimationTemplateFactory';
import { AnimationViewportManager } from './AnimationViewportManager';
import { AnimatedIconPlaybackMode, ANIMATION_SELECTORS, RegisteredAnimatedTarget } from './AnimationTypes';

/**
 * Handles DOM mounting, reconciliation, and cleanup of live animated icons.
 * Reconciles the in-memory animated target map against active DOM nodes in native Explorer and Notebook Navigator.
 * Strictly adheres to DRY principles by consolidating node synthesis and property injection into unified helpers.
 */
export class AnimationDomMounter {
    private _templateFactory: AnimationTemplateFactory;
    private _viewportManager: AnimationViewportManager;
    private _classifier: AnimationClassifier;

    constructor(
        templateFactory: AnimationTemplateFactory,
        viewportManager: AnimationViewportManager,
        classifier: AnimationClassifier
    ) {
        this._templateFactory = templateFactory;
        this._viewportManager = viewportManager;
        this._classifier = classifier;
    }

    /**
     * Completely removes all live animated icon DOM elements and resets row classes across all containers.
     */
    public cleanAllLiveIcons(containers: HTMLElement[]): void {
        for (let i = 0; i < containers.length; i++) {
            const liveIcons = containers[i].querySelectorAll<HTMLElement>(ANIMATION_SELECTORS.LIVE_ICON);
            for (let j = 0; j < liveIcons.length; j++) {
                const liveIcon = liveIcons[j];
                if (liveIcon.closest('.cf-interactive-divider')) continue;
                const rowEl = liveIcon.closest<HTMLElement>(ANIMATION_SELECTORS.NAV_ROW);
                rowEl?.classList.remove('cf-animated-icon-active', 'cf-has-animated-closed', 'cf-has-animated-open');
                this._viewportManager.unobserve(liveIcon);
                liveIcon.remove();
            }
        }
    }

    /**
     * Reconciles animated icon targets across all visible navigation containers.
     * Mutation-driven updates can limit mounting to the affected DOM subtrees.
     */
    public reconcile(
        containers: HTMLElement[],
        animatedTargetsMap: Map<string, RegisteredAnimatedTarget>,
        customFolderColors: Record<string, unknown>,
        customIcons: Record<string, unknown>,
        getRawSvg: (iconId: string) => string,
        scoped = false,
        playbackMode: AnimatedIconPlaybackMode = 'play-once-on-scroll',
        forceRemount = false,
        speed = 1
    ): void {
        if (containers.length === 0 || animatedTargetsMap.size === 0) return;

        for (let i = 0; i < containers.length; i++) {
            const container = containers[i];

            // 1. Clean up stale live icons that no longer match animatedTargetsMap
            this.pruneStaleIcons(container, animatedTargetsMap);

            // 2. Mount or update active animated icons for each target
            if (scoped) {
                this.mountScopedTargets(container, animatedTargetsMap, customFolderColors, customIcons, getRawSvg, playbackMode, forceRemount, speed);
            } else {
                this.mountActiveTargets(container, animatedTargetsMap, customFolderColors, customIcons, getRawSvg, playbackMode, forceRemount, speed);
            }
        }
    }

    private pruneStaleIcons(container: HTMLElement, targetsMap: Map<string, RegisteredAnimatedTarget>): void {
        const existingLiveIcons = container.querySelectorAll<HTMLElement>(ANIMATION_SELECTORS.LIVE_ICON);
        for (let j = 0; j < existingLiveIcons.length; j++) {
            const liveIcon = existingLiveIcons[j];
            if (liveIcon.closest('.cf-interactive-divider')) continue;
            const rowEl = liveIcon.closest<HTMLElement>(ANIMATION_SELECTORS.NAV_ROW);
            const rowPath = rowEl?.getAttribute('data-path');
            const targetConfig = rowPath ? targetsMap.get(rowPath) : undefined;

            if (!rowPath || !targetConfig) {
                rowEl?.classList.remove('cf-animated-icon-active', 'cf-has-animated-closed', 'cf-has-animated-open');
                this._viewportManager.unobserve(liveIcon);
                liveIcon.remove();
                continue;
            }

            const state = liveIcon.getAttribute('data-state');
            const iconId = liveIcon.getAttribute('data-icon-id');
            const expectedIconId = state === 'open'
                ? targetConfig.openIconId
                : (state === 'closed'
                    ? targetConfig.closedIconId
                    : (state === 'active' ? targetConfig.activeIconId : targetConfig.iconId));

            if (!expectedIconId || iconId !== expectedIconId) {
                this._viewportManager.unobserve(liveIcon);
                liveIcon.remove();
            }
        }
    }

    private mountActiveTargets(
        container: HTMLElement,
        targetsMap: Map<string, RegisteredAnimatedTarget>,
        customFolderColors: Record<string, unknown>,
        customIcons: Record<string, unknown>,
        getRawSvg: (iconId: string) => string,
        playbackMode: AnimatedIconPlaybackMode,
        forceRemount: boolean,
        speed: number
    ): void {
        for (const [targetPath, targetConfig] of targetsMap.entries()) {
            const safePath = safeEscape(targetPath);
            const titleEl = container.querySelector<HTMLElement>(
                `${ANIMATION_SELECTORS.TARGET_ROW_IS}[data-path="${safePath}"]`
            );
            if (titleEl) {
                this.mountTarget(titleEl, targetPath, targetConfig, customFolderColors, customIcons, getRawSvg, playbackMode, forceRemount, speed);
            }
        }
    }

    private mountScopedTargets(
        scope: HTMLElement,
        targetsMap: Map<string, RegisteredAnimatedTarget>,
        customFolderColors: Record<string, unknown>,
        customIcons: Record<string, unknown>,
        getRawSvg: (iconId: string) => string,
        playbackMode: AnimatedIconPlaybackMode,
        forceRemount: boolean,
        speed: number
    ): void {
        const rows: HTMLElement[] = [];
        if (scope.matches(ANIMATION_SELECTORS.TARGET_ROW_IS) && scope.hasAttribute('data-path')) {
            rows.push(scope);
        }
        const descendants = scope.querySelectorAll<HTMLElement>(`${ANIMATION_SELECTORS.TARGET_ROW_IS}[data-path]`);
        for (let i = 0; i < descendants.length; i++) rows.push(descendants[i]);

        for (let i = 0; i < rows.length; i++) {
            const titleEl = rows[i];
            const targetPath = titleEl.getAttribute('data-path');
            const targetConfig = targetPath ? targetsMap.get(targetPath) : undefined;
            if (targetPath && targetConfig) {
                this.mountTarget(titleEl, targetPath, targetConfig, customFolderColors, customIcons, getRawSvg, playbackMode, forceRemount, speed);
            }
        }
    }

    private mountTarget(
        titleEl: HTMLElement,
        targetPath: string,
        targetConfig: RegisteredAnimatedTarget,
        customFolderColors: Record<string, unknown>,
        customIcons: Record<string, unknown>,
        getRawSvg: (iconId: string) => string,
        playbackMode: AnimatedIconPlaybackMode,
        forceRemount: boolean,
        speed: number
    ): void {
        const textEl = titleEl.querySelector<HTMLElement>(ANIMATION_SELECTORS.NAV_TEXT);
        if (!textEl) return;

        const styleObj = customFolderColors[targetPath] || customIcons[targetPath];
        const customIconColor = (typeof styleObj === 'object' && styleObj !== null) ? (styleObj as { iconColor?: string }).iconColor : undefined;

        // Notebook Navigator dedicated icon container slot
        const nnIconSlot = titleEl.querySelector<HTMLElement>(ANIMATION_SELECTORS.NN_ICON_SLOT);

        // Synchronize row classes for CSS ::before static icon suppression
        this.syncRowStateClasses(titleEl, targetConfig);

        // Folder closed/open states and file default/active states are independent.
        if (targetConfig.iconId) {
            this.mountOrUpdateLiveIcon(titleEl, textEl, nnIconSlot, targetConfig.iconId, null, 'both', customIconColor, getRawSvg, playbackMode, forceRemount, speed);
        } else {
            if (targetConfig.closedIconId) {
                this.mountOrUpdateLiveIcon(titleEl, textEl, nnIconSlot, targetConfig.closedIconId, 'cf-animated-closed', 'closed', customIconColor, getRawSvg, playbackMode, forceRemount, speed);
            }
            if (targetConfig.openIconId) {
                this.mountOrUpdateLiveIcon(titleEl, textEl, nnIconSlot, targetConfig.openIconId, 'cf-animated-open', 'open', customIconColor, getRawSvg, playbackMode, forceRemount, speed);
            }
        }
        if (targetConfig.activeIconId) {
            this.mountOrUpdateLiveIcon(titleEl, textEl, nnIconSlot, targetConfig.activeIconId, 'cf-animated-active-file', 'active', customIconColor, getRawSvg, playbackMode, forceRemount, speed);
        }
    }

    private syncRowStateClasses(titleEl: HTMLElement, config: RegisteredAnimatedTarget): void {
        if (config.iconId) {
            titleEl.classList.add('cf-animated-icon-active');
            titleEl.classList.remove('cf-has-animated-closed', 'cf-has-animated-open');
        } else {
            titleEl.classList.remove('cf-animated-icon-active');
            titleEl.classList.toggle('cf-has-animated-closed', !!config.closedIconId);
            titleEl.classList.toggle('cf-has-animated-open', !!config.openIconId);
        }
    }

    /**
     * Single unified, DRY helper for creating, updating, and injecting live icon elements.
     */
    private mountOrUpdateLiveIcon(
        titleEl: HTMLElement,
        textEl: HTMLElement,
        nnIconSlot: HTMLElement | null,
        iconId: string,
        stateCls: 'cf-animated-closed' | 'cf-animated-open' | 'cf-animated-active-file' | null,
        stateAttr: 'closed' | 'open' | 'active' | 'both',
        customIconColor: string | undefined,
        getRawSvg: (iconId: string) => string,
        playbackMode: AnimatedIconPlaybackMode,
        forceRemount: boolean,
        speed: number
    ): void {
        const rawSvg = getRawSvg(iconId);
        const isLooping = this._classifier.isLoopingAnimatedIcon(iconId, rawSvg);
        const template = this._templateFactory.getTemplate(iconId, rawSvg, isLooping, playbackMode, speed);
        if (!template) return;

        const selector = stateCls
            ? `.cf-live-animated-icon.${stateCls}`
            : `.cf-live-animated-icon:not(.cf-animated-closed):not(.cf-animated-open):not(.cf-animated-active-file)`;
        const existingIcon = titleEl.querySelector<HTMLElement>(selector);

        if (!existingIcon) {
            this.insertNewLiveIcon(titleEl, textEl, nnIconSlot, template, iconId, stateCls, stateAttr, customIconColor);
        } else if (forceRemount || existingIcon.getAttribute('data-icon-id') !== iconId) {
            this._viewportManager.unobserve(existingIcon);
            existingIcon.remove();
            this.insertNewLiveIcon(titleEl, textEl, nnIconSlot, template, iconId, stateCls, stateAttr, customIconColor);
        } else if (customIconColor) {
            // Update color without tearing down active animation
            existingIcon.setCssProps({ '--cf-animated-icon-color': customIconColor });
        }
    }

    private insertNewLiveIcon(
        titleEl: HTMLElement,
        textEl: HTMLElement,
        nnIconSlot: HTMLElement | null,
        template: HTMLElement,
        iconId: string,
        stateCls: 'cf-animated-closed' | 'cf-animated-open' | 'cf-animated-active-file' | null,
        stateAttr: 'closed' | 'open' | 'active' | 'both',
        customIconColor: string | undefined
    ): void {
        const cloned = template.cloneNode(true) as HTMLElement & { _cfWasOffscreen?: boolean };
        cloned.setAttribute('data-icon-id', iconId);
        cloned.setAttribute('data-state', stateAttr);
        cloned.setAttribute('data-cf-visible', 'true');
        if (stateCls) cloned.classList.add(stateCls);
        if (iconId.startsWith('meteocons-') || iconId.startsWith('meteocons:') || iconId.startsWith('meteocons_')) {
            cloned.classList.add('cf-meteocons');
        }
        cloned._cfWasOffscreen = false;

        if (customIconColor) {
            cloned.setCssProps({ '--cf-animated-icon-color': customIconColor });
        }

        if (nnIconSlot) {
            nnIconSlot.appendChild(cloned);
        } else {
            textEl.parentElement?.insertBefore(cloned, textEl);
        }

        this._viewportManager.observe(cloned);
    }
}
