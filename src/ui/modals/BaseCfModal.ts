import * as obsidian from 'obsidian';
import { IColorfulFoldersPlugin } from '../../common/types';

export interface SegmentedOption {
    value: string;
    label: string;
    icon?: string;
}

/**
 * Shared OOP base class for Colorful Folders modals, providing DRY UI builders
 * for segmented controls, compact sliders, toggle icon buttons, and icon rendering.
 */
export abstract class BaseCfModal extends obsidian.Modal {
    protected readonly plugin: IColorfulFoldersPlugin;

    constructor(app: obsidian.App, plugin: IColorfulFoldersPlugin) {
        super(app);
        this.plugin = plugin;
    }

    /**
     * Renders a segmented pill bar supporting icon-only or icon + label options.
     */
    protected createSegmentedControl(
        parent: HTMLElement,
        options: SegmentedOption[],
        initialValue: string,
        onChange: (val: string) => void
    ): HTMLElement {
        const seg = parent.createDiv({ cls: 'cf-segmented' });
        const buttons: HTMLButtonElement[] = [];

        for (const opt of options) {
            const btn = seg.createEl('button', {
                type: 'button',
                cls: `cf-seg-btn${opt.value === initialValue ? ' is-active' : ''}`
            });
            if (opt.icon) {
                obsidian.setIcon(btn.createSpan({ cls: 'cf-seg-icon' }), opt.icon);
                btn.setAttribute('aria-label', opt.label);
                btn.setAttribute('title', opt.label);
                if (options.length <= 2) {
                    btn.createSpan({ text: opt.label });
                }
            } else {
                btn.setText(opt.label);
            }
            btn.onclick = () => {
                for (const b of buttons) b.classList.remove('is-active');
                btn.classList.add('is-active');
                onChange(opt.value);
            };
            buttons.push(btn);
        }
        return seg;
    }

    /**
     * Renders an icon + label + live value readout slider.
     */
    protected createCompactSlider(
        parent: HTMLElement,
        opts: {
            label: string;
            icon?: string;
            min: number;
            max: number;
            step?: number;
            value: number;
            unit?: string;
            onChange: (val: number) => void;
        }
    ): { input: HTMLInputElement; valueEl: HTMLSpanElement } {
        const unit = opts.unit ?? '';
        const wrap = parent.createDiv({ cls: 'cf-ap-slider-item' });
        wrap.setAttribute('title', opts.label);

        const head = wrap.createDiv({ cls: 'cf-ap-slider-head' });
        const left = head.createSpan({ cls: 'cf-ap-slider-icon' });
        if (opts.icon) {
            obsidian.setIcon(left.createSpan({ cls: 'cf-ap-slider-svg' }), opts.icon);
        }
        left.createSpan({ text: opts.label, cls: 'cf-ap-slider-name' });

        const valueEl = head.createSpan({ text: `${opts.value}${unit}`, cls: 'cf-ap-slider-val' });
        const input = wrap.createEl('input', { type: 'range', cls: 'cf-ap-range' });
        input.min = String(opts.min);
        input.max = String(opts.max);
        if (opts.step !== undefined) input.step = String(opts.step);
        input.value = String(opts.value);
        input.setAttribute('aria-label', opts.label);

        input.addEventListener('input', () => {
            const val = opts.step !== undefined && opts.step % 1 !== 0
                ? parseFloat(input.value)
                : parseInt(input.value, 10);
            valueEl.setText(`${val}${unit}`);
            opts.onChange(val);
        });

        return { input, valueEl };
    }

    /**
     * Renders an icon toggle button (used for Bold, Italic, Rainbow, Uppercase).
     */
    protected createToggleIconButton(
        parent: HTMLElement,
        opts: {
            icon: string;
            label: string;
            active: boolean;
            cls?: string;
            onToggle: (next: boolean) => void;
        }
    ): HTMLButtonElement {
        const btn = parent.createEl('button', {
            type: 'button',
            cls: `${opts.cls ?? 'cf-ap-typo-btn'}${opts.active ? ' is-active' : ''}`
        });
        obsidian.setIcon(btn, opts.icon);
        btn.setAttribute('aria-label', opts.label);
        btn.setAttribute('title', opts.label);
        let state = opts.active;
        btn.onclick = () => {
            state = !state;
            btn.classList.toggle('is-active', state);
            opts.onToggle(state);
        };
        return btn;
    }

    /**
     * Renders an emoji, custom SVG, or Obsidian Lucide icon into `target`.
     */
    protected renderIconInto(target: HTMLElement, iconId: string, sizePx: string, fallbackIcon = 'image-plus'): void {
        if (!iconId) {
            obsidian.setIcon(target, fallbackIcon);
            return;
        }
        if (this.plugin.iconManager.isEmojiIcon(iconId)) {
            target.setText(iconId);
            return;
        }
        const customSvg = this.plugin.iconManager.getIconSvg(iconId, false);
        if (customSvg) {
            try {
                // eslint-disable-next-line no-unsanitized/method -- Contextual fragment is safe here as svg content comes from curated internal asset maps or local files
                const frag = activeDocument.createRange().createContextualFragment(customSvg);
                const svgEl = frag.querySelector('svg');
                if (svgEl) {
                    svgEl.removeAttribute('width');
                    svgEl.removeAttribute('height');
                    (svgEl as unknown as HTMLElement).setCssStyles({ width: sizePx, height: sizePx });
                    target.appendChild(svgEl);
                    return;
                }
            } catch {
                // fallback
            }
        }
        try {
            obsidian.setIcon(target, iconId);
            const svg = target.querySelector('svg') as unknown as HTMLElement | null;
            if (svg) svg.setCssStyles({ width: sizePx, height: sizePx });
        } catch {
            obsidian.setIcon(target, fallbackIcon);
        }
    }
}
