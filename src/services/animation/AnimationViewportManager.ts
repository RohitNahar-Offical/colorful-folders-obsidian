import { AnimationClassifier } from './AnimationClassifier';
import { AnimationTemplateFactory } from './AnimationTemplateFactory';
import { AnimatedIconPlaybackMode, ANIMATION_SELECTORS, IconPlaybackMeta } from './AnimationTypes';

/**
 * Manages IntersectionObserver viewport culling, playback state transitions, and document visibility listeners.
 * Pauses off-screen animations to maintain 0% idle CPU and batches viewport-entry replays via requestAnimationFrame.
 */
export class AnimationViewportManager {
    private _intersectionObserver: IntersectionObserver | null = null;
    private _observed = new WeakSet<HTMLElement>();
    private _playbackMeta = new WeakMap<HTMLElement, IconPlaybackMeta>();
    private _pendingReplayQueue = new Set<HTMLElement>();
    private _replayRafId: number | null = null;
    private _classifier: AnimationClassifier;
    private _templateFactory: AnimationTemplateFactory;
    private _onVisibilityChangeHandler = (): void => {
        this.handleVisibilityChange();
    };
    private _getOpenDocuments: () => Document[];
    private _getAllContainers: () => HTMLElement[];
    private _getRawSvg: (iconId: string) => string;
    private _getPlaybackMode: () => AnimatedIconPlaybackMode;
    private _getSpeed: () => number;

    constructor(
        classifier: AnimationClassifier,
        templateFactory: AnimationTemplateFactory,
        getOpenDocuments: () => Document[],
        getAllContainers: () => HTMLElement[],
        getRawSvg?: (iconId: string) => string,
        getPlaybackMode?: () => AnimatedIconPlaybackMode,
        getSpeed?: () => number
    ) {
        this._classifier = classifier;
        this._templateFactory = templateFactory;
        this._getOpenDocuments = getOpenDocuments;
        this._getAllContainers = getAllContainers;
        this._getRawSvg = getRawSvg || (() => '');
        this._getPlaybackMode = getPlaybackMode || (() => 'play-once-on-scroll');
        this._getSpeed = getSpeed || (() => 1);

        if (typeof IntersectionObserver !== 'undefined') {
            this._intersectionObserver = new IntersectionObserver((entries) => {
                const mode = this._getPlaybackMode();
                for (let i = 0; i < entries.length; i++) {
                    const entry = entries[i];
                    if (entry.target && entry.target.instanceOf(HTMLElement)) {
                        const targetEl = entry.target;
                        let meta = this._playbackMeta.get(targetEl);
                        if (!meta) {
                            meta = { state: 'idle', wasOffscreen: false, lastReplay: 0 };
                            this._playbackMeta.set(targetEl, meta);
                        }

                        if (entry.isIntersecting) {
                            targetEl.setAttribute('data-cf-visible', 'true');
                            const iconId = targetEl.getAttribute('data-icon-id');
                            if (meta.wasOffscreen) {
                                meta.wasOffscreen = false;
                                const shouldReplay = mode === 'play-once-on-scroll' ||
                                    (!!iconId && this._classifier.isLoopingAnimatedIcon(iconId, this._getRawSvg(iconId)));
                                if (shouldReplay) {
                                    this._pendingReplayQueue.add(targetEl);
                                    this.scheduleReplayFlush();
                                }
                            } else if (meta.state === 'idle') {
                                meta.state = 'playing';
                            }
                            const svg = targetEl.querySelector('svg') as unknown as { unpauseAnimations?: () => void };
                            if (svg && typeof svg.unpauseAnimations === 'function') {
                                try { svg.unpauseAnimations(); } catch { void 0; }
                            }
                        } else {
                            targetEl.setAttribute('data-cf-visible', 'false');
                            meta.wasOffscreen = true;
                            if (mode === 'play-once-on-scroll') {
                                meta.state = 'completed';
                            }
                            this._pendingReplayQueue.delete(targetEl);
                            const svg = targetEl.querySelector('svg') as unknown as { pauseAnimations?: () => void };
                            if (svg && typeof svg.pauseAnimations === 'function') {
                                try { svg.pauseAnimations(); } catch { void 0; }
                            }
                        }
                    }
                }
            }, { root: null, rootMargin: '48px', threshold: 0.05 });
        }

        this.registerVisibilityListeners();
    }

    private scheduleReplayFlush(): void {
        if (this._replayRafId !== null) return;
        this._replayRafId = window.requestAnimationFrame(() => {
            this._replayRafId = null;
            const now = Date.now();
            this._pendingReplayQueue.forEach((el) => {
                if (!el.isConnected || el.getAttribute('data-cf-visible') !== 'true') return;
                const meta = this._playbackMeta.get(el);
                if (meta && now - meta.lastReplay < 150) return;
                if (meta) {
                    meta.lastReplay = now;
                    meta.state = 'playing';
                }
                this.wakeElement(el);
            });
            this._pendingReplayQueue.clear();
        });
    }

    private registerVisibilityListeners(): void {
        try {
            const docs = this._getOpenDocuments();
            for (let i = 0; i < docs.length; i++) {
                docs[i].addEventListener('visibilitychange', this._onVisibilityChangeHandler);
            }
        } catch {
            void 0;
        }
    }

    public handleVisibilityChange(): void {
        const docs = this._getOpenDocuments();
        for (let i = 0; i < docs.length; i++) {
            const doc = docs[i];
            const isDocHidden = doc.hidden;
            doc.documentElement?.setCssProps({ '--cf-icon-play-state': isDocHidden ? 'paused' : 'running' });
        }

        const allContainers = this._getAllContainers();
        for (let i = 0; i < allContainers.length; i++) {
            const container = allContainers[i];
            const doc = container.ownerDocument;
            const isDocHidden = doc ? doc.hidden : false;
            const icons = container.querySelectorAll<HTMLElement>(ANIMATION_SELECTORS.ANY_ANIMATED_ICON);
            for (let j = 0; j < icons.length; j++) {
                const icon = icons[j];
                const svg = icon.querySelector('svg') as unknown as { pauseAnimations?: () => void; unpauseAnimations?: () => void };
                if (svg) {
                    if (isDocHidden && typeof svg.pauseAnimations === 'function') {
                        try { svg.pauseAnimations(); } catch { void 0; }
                    } else if (!isDocHidden && typeof svg.unpauseAnimations === 'function') {
                        if (icon.getAttribute('data-cf-visible') === 'true') {
                            try { svg.unpauseAnimations(); } catch { void 0; }
                        }
                    }
                }
            }
        }
    }

    public syncSpeed(speed: number): void {
        const docs = this._getOpenDocuments();
        for (let i = 0; i < docs.length; i++) {
            docs[i].documentElement?.setCssProps({ '--cf-icon-speed-scale': String(speed) });
        }
    }

    public syncPlaybackMode(mode: AnimatedIconPlaybackMode): void {
        const docs = this._getOpenDocuments();
        for (let i = 0; i < docs.length; i++) {
            docs[i].body?.setAttribute('data-cf-anim-mode', mode);
        }
    }

    public observe(el: HTMLElement): void {
        if (!this._intersectionObserver || this._observed.has(el)) return;
        this._observed.add(el);
        this._playbackMeta.set(el, { state: 'idle', wasOffscreen: false, lastReplay: 0 });
        this._intersectionObserver.observe(el);
    }

    public unobserve(el: HTMLElement): void {
        this._pendingReplayQueue.delete(el);
        this._playbackMeta.delete(el);
        if (!this._intersectionObserver) return;
        this._observed.delete(el);
        this._intersectionObserver.unobserve(el);
    }

    /**
     * Recovers or replays SMIL and CSS/WAAPI animations when an element enters the visible viewport.
     */
    public wakeElement(el: HTMLElement): void {
        const iconId = el.getAttribute('data-icon-id');
        if (!iconId) return;
        const rawSvg = this._getRawSvg(iconId);
        const mode = this._getPlaybackMode();

        if (this._classifier.isSmilAnimated(iconId, rawSvg)) {
            const isLooping = this._classifier.isLoopingAnimatedIcon(iconId, rawSvg);
            const template = this._templateFactory.getTemplate(iconId, rawSvg, isLooping, mode, this._getSpeed());
            if (!template) return;

            const freshSvg = template.querySelector('svg')?.cloneNode(true);
            if (!freshSvg) return;

            const oldSvg = el.querySelector('svg');
            if (oldSvg) {
                el.replaceChild(freshSvg, oldSvg);
            } else {
                el.appendChild(freshSvg);
            }
            return;
        }

        // CSS / Web Animations API restart without DOM replacement
        const svg = el.querySelector('svg');
        if (svg && typeof svg.getAnimations === 'function') {
            const animations = svg.getAnimations({ subtree: true });
            for (let i = 0; i < animations.length; i++) {
                try {
                    animations[i].currentTime = 0;
                    animations[i].play();
                } catch {
                    void 0;
                }
            }
        }
    }

    public destroy(): void {
        if (this._replayRafId !== null) {
            window.cancelAnimationFrame(this._replayRafId);
            this._replayRafId = null;
        }
        this._pendingReplayQueue.clear();

        try {
            const docs = this._getOpenDocuments();
            for (let i = 0; i < docs.length; i++) {
                docs[i].removeEventListener('visibilitychange', this._onVisibilityChangeHandler);
            }
        } catch {
            void 0;
        }

        if (this._intersectionObserver) {
            this._intersectionObserver.disconnect();
            this._intersectionObserver = null;
        }
    }
}
