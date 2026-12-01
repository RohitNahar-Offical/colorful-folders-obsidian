import { LRUCache } from '../../common/LRUCache';
import { AnimatedIconPlaybackMode } from './AnimationTypes';

/**
 * Compiles, sanitizes, and caches SVG template elements for live animated icons.
 * Enforces XSS security guards, strips bounding box hit targets, and normalizes aspect ratios and playback modes.
 */
export class AnimationTemplateFactory {
    private _animatedTemplateCache = new LRUCache<string, HTMLElement>(512);
    private _domParser: DOMParser | null = typeof DOMParser !== 'undefined' ? new DOMParser() : null;

    /**
     * Compiles a sanitized, pre-structured template element for an animated icon.
     */
    public getTemplate(
        iconId: string,
        rawSvg: string,
        isLooping: boolean,
        playbackMode: AnimatedIconPlaybackMode = 'play-once-on-scroll',
        speed = 1
    ): HTMLElement | null {
        if (!iconId) return null;

        const safeSpeed = speed > 0 ? speed : 1;
        const cacheKey = `${playbackMode}:${safeSpeed}:${iconId}`;
        const cached = this._animatedTemplateCache.get(cacheKey);
        if (cached) return cached;

        if (!rawSvg) return null;

        const parser = this._domParser;
        if (!parser) return null;

        try {
            let doc = parser.parseFromString(rawSvg, 'image/svg+xml');
            if (doc.getElementsByTagName('parsererror').length > 0) {
                doc = parser.parseFromString(rawSvg, 'text/html');
            }

            // Security: strip active scripts, iframes, and on* handlers
            const dangerousTags = ['script', 'iframe', 'object', 'embed', 'foreignobject'];
            for (let i = 0; i < dangerousTags.length; i++) {
                doc.querySelectorAll(dangerousTags[i]).forEach(el => el.remove());
            }
            if (rawSvg.includes('on') || rawSvg.includes('ON')) {
                doc.querySelectorAll('*').forEach(el => {
                    const attrs = Array.from(el.attributes);
                    for (let i = 0; i < attrs.length; i++) {
                        if (attrs[i].name.toLowerCase().startsWith('on')) {
                            el.removeAttribute(attrs[i].name);
                        }
                    }
                });
            }

            // Strip dummy hit-target / bounding-box rects and outer framing rects from Lottie interactive exports
            if (rawSvg.includes('rect') || rawSvg.includes('RECT')) {
                doc.querySelectorAll('rect').forEach(rect => {
                    const wStr = rect.getAttribute('width');
                    const hStr = rect.getAttribute('height');
                    const xStr = rect.getAttribute('x');
                    const yStr = rect.getAttribute('y');
                    const pe = rect.getAttribute('pointer-events');
                    const id = rect.getAttribute('id') || '';
                    const w = wStr ? parseFloat(wStr) : 0;
                    const h = hStr ? parseFloat(hStr) : 0;
                    const x = xStr ? parseFloat(xStr) : 0;
                    const y = yStr ? parseFloat(yStr) : 0;

                    const isHitTarget = (w === 32 && h === 32) || pe === 'all' || id.endsWith('_a') || id.endsWith('_b');
                    const isOuterFrame = (w >= 16 && h >= 16 && x <= 8 && y <= 8 && (rect.hasAttribute('stroke') || rect.getAttribute('fill') === 'none'));

                    if (isHitTarget || isOuterFrame) {
                        rect.remove();
                    }
                });
            }

            const svg = doc.querySelector('svg');
            if (!svg) return null;

            if (!svg.hasAttribute('xmlns')) svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
            svg.setAttribute('overflow', 'visible');
            svg.removeAttribute('width');
            svg.removeAttribute('height');

            this.normalizeSmilPlayback(svg, playbackMode, isLooping, safeSpeed);

            const wrap = createSpan();
            wrap.className = 'cf-live-animated-icon cf-animated-icon';
            wrap.setAttribute('data-icon-id', iconId);

            if (iconId.startsWith('meteocons-') || iconId.startsWith('meteocons:') || iconId.startsWith('meteocons_')) {
                wrap.classList.add('cf-meteocons');
            }
            if (playbackMode === 'continuous' || isLooping) {
                wrap.classList.add('cf-has-native-loop');
            }
            wrap.appendChild(svg);

            this._animatedTemplateCache.set(cacheKey, wrap);
            return wrap;
        } catch {
            return null;
        }
    }

    /**
     * Parses a SMIL time literal (e.g. "0.4s", "400ms") into seconds, or returns null.
     */
    private parseSmilTimeSec(val: string): number | null {
        const trimmed = val.trim();
        const m = /^([+-]?\d*\.?\d+)(ms|s)?$/i.exec(trimmed);
        if (!m) return null;
        const num = parseFloat(m[1]);
        if (!Number.isFinite(num)) return null;
        return m[2]?.toLowerCase() === 'ms' ? num / 1000 : num;
    }

    private formatSmilTimeSec(sec: number): string {
        const rounded = Math.max(0.05, Math.round(sec * 1000) / 1000);
        return `${rounded}s`;
    }

    /**
     * Scales SMIL `dur` and numeric `begin` offsets by `1 / speed`.
     */
    private scaleSmilTiming(anim: SVGAnimationElement, speed: number): { durSec: number; beginOffsetSec: number } {
        const rawDur = anim.getAttribute('dur') || '0.4s';
        const parsedDur = this.parseSmilTimeSec(rawDur);
        const baseDurSec = parsedDur !== null && parsedDur > 0 ? parsedDur : 0.4;
        const scaledDurSec = baseDurSec / speed;
        if (speed !== 1 && parsedDur !== null && parsedDur > 0) {
            anim.setAttribute('dur', this.formatSmilTimeSec(scaledDurSec));
        }

        let maxBeginOffsetSec = 0;
        const rawBegin = anim.getAttribute('begin');
        if (rawBegin && !rawBegin.includes('.click')) {
            const parts = rawBegin.split(';').map(p => p.trim()).filter(Boolean);
            const scaledParts: string[] = [];
            for (let i = 0; i < parts.length; i++) {
                const part = parts[i];
                const numTime = this.parseSmilTimeSec(part);
                if (numTime !== null) {
                    const scaled = numTime / speed;
                    if (scaled > maxBeginOffsetSec) maxBeginOffsetSec = scaled;
                    scaledParts.push(speed !== 1 ? `${Math.round(scaled * 1000) / 1000}s` : part);
                } else {
                    const syncMatch = /^([a-z0-9_-]+\.(?:begin|end))([+-]\d*\.?\d+(?:ms|s)?)?$/i.exec(part);
                    if (syncMatch && syncMatch[2] && speed !== 1) {
                        const off = this.parseSmilTimeSec(syncMatch[2]);
                        if (off !== null) {
                            const scaledOff = Math.round((off / speed) * 1000) / 1000;
                            const sign = scaledOff >= 0 ? '+' : '';
                            scaledParts.push(`${syncMatch[1]}${sign}${scaledOff}s`);
                            continue;
                        }
                    }
                    scaledParts.push(part);
                }
            }
            if (speed !== 1 && scaledParts.length > 0) {
                anim.setAttribute('begin', scaledParts.join(';'));
            }
        }

        return { durSec: scaledDurSec, beginOffsetSec: maxBeginOffsetSec };
    }

    /**
     * Normalizes SMIL animation elements across all icon packs to obey playback mode and speed.
     */
    private normalizeSmilPlayback(
        svg: SVGElement,
        playbackMode: AnimatedIconPlaybackMode,
        isNativelyLooping: boolean,
        speed: number
    ): void {
        const anims = svg.querySelectorAll<SVGAnimationElement>('animate, animateTransform, animateMotion, set');
        if (anims.length === 0) return;

        let maxEndSec = 0;
        const pacedCandidates: Array<{ anim: SVGAnimationElement; offsetSec: number }> = [];

        for (let i = 0; i < anims.length; i++) {
            const anim = anims[i];
            const beginAttr = anim.getAttribute('begin') || '';
            if (beginAttr.includes('.click')) continue;

            const { durSec, beginOffsetSec } = this.scaleSmilTiming(anim, speed);
            if (beginOffsetSec + durSec > maxEndSec) {
                maxEndSec = beginOffsetSec + durSec;
            }

            if (playbackMode === 'continuous') {
                if (!isNativelyLooping && !/\.(end|begin)/i.test(beginAttr)) {
                    pacedCandidates.push({ anim, offsetSec: beginOffsetSec });
                }
            } else {
                // play-once-on-scroll: force finite single-pass playback and freeze on final frame
                if (anim.getAttribute('repeatCount') === 'indefinite' || anim.hasAttribute('repeatCount')) {
                    anim.setAttribute('repeatCount', '1');
                }
                if (anim.getAttribute('repeatDur') === 'indefinite') {
                    anim.removeAttribute('repeatDur');
                }
                if (beginAttr.includes(';') && /\.end/i.test(beginAttr)) {
                    const parts = beginAttr.split(';').map(p => p.trim()).filter(p => p && !/\.end/i.test(p));
                    anim.setAttribute('begin', parts.length > 0 ? parts.join(';') : '0s');
                }
                if (!anim.hasAttribute('fill')) {
                    anim.setAttribute('fill', 'freeze');
                }
            }
        }

        // For non-looping SMIL packs (e.g. line-md) in continuous mode, pace the full sequence
        // with a breathing pause via a single lightweight SMIL cycle driver instead of strobing.
        if (playbackMode === 'continuous' && pacedCandidates.length > 0) {
            const pauseSec = 1.2 / speed;
            const cycleDurSec = Math.max(0.8 / speed, maxEndSec) + pauseSec;
            const padId = 'cf_loop_pad';
            const pad = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'animate');
            pad.setAttribute('id', padId);
            pad.setAttribute('attributeName', 'opacity');
            pad.setAttribute('from', '1');
            pad.setAttribute('to', '1');
            pad.setAttribute('dur', this.formatSmilTimeSec(cycleDurSec));
            pad.setAttribute('begin', `0s;${padId}.end`);
            svg.appendChild(pad);

            for (let i = 0; i < pacedCandidates.length; i++) {
                const { anim, offsetSec } = pacedCandidates[i];
                const roundedOffset = Math.round(offsetSec * 1000) / 1000;
                anim.setAttribute('begin', roundedOffset > 0 ? `${padId}.begin+${roundedOffset}s` : `${padId}.begin`);
                anim.setAttribute('repeatCount', '1');
                if (!anim.hasAttribute('fill')) {
                    anim.setAttribute('fill', 'freeze');
                }
            }
        }
    }

    /**
     * Clears template cache (for a single icon or globally).
     */
    public clearCache(iconId?: string): void {
        if (iconId) {
            // Speed-keyed entries can span arbitrary slider values; clear cache to avoid stale speed variants
            this._animatedTemplateCache.clear();
        } else {
            this._animatedTemplateCache.clear();
        }
    }
}
