export interface VirtualGridWindow {
    columns: number;
    startIndex: number;
    endIndex: number;
    totalHeight: number;
}

/**
 * Pure geometry calculation kept separate so the bounded-rendering behavior can
 * be regression-tested without an Obsidian or DOM runtime.
 */
export function calculateVirtualGridWindow(
    itemCount: number,
    scrollTop: number,
    viewportHeight: number,
    contentWidth: number,
    itemSize: number,
    gap: number,
    overscanRows: number
): VirtualGridWindow {
    const count = Math.max(0, itemCount);
    const size = Math.max(1, itemSize);
    const safeGap = Math.max(0, gap);
    const stride = size + safeGap;
    const columns = Math.max(1, Math.floor((Math.max(0, contentWidth) + safeGap) / stride));
    const rowCount = Math.ceil(count / columns);
    const totalHeight = rowCount > 0 ? rowCount * size + (rowCount - 1) * safeGap : 0;

    if (count === 0) {
        return { columns, startIndex: 0, endIndex: 0, totalHeight: 0 };
    }

    const safeScrollTop = Math.max(0, scrollTop);
    const safeViewportHeight = Math.max(size, viewportHeight);
    const safeOverscan = Math.max(0, overscanRows);
    const startRow = Math.max(0, Math.floor(safeScrollTop / stride) - safeOverscan);
    const endRow = Math.min(
        rowCount,
        Math.ceil((safeScrollTop + safeViewportHeight) / stride) + safeOverscan
    );

    return {
        columns,
        startIndex: Math.min(count, startRow * columns),
        endIndex: Math.min(count, endRow * columns),
        totalHeight
    };
}

export interface VirtualizedIconGridOptions<T> {
    container: HTMLElement;
    itemSize: number;
    gap: number;
    overscanRows?: number;
    renderItem: (item: T, cell: HTMLElement) => void;
}

type AnimatedSvg = SVGSVGElement & {
    pauseAnimations?: () => void;
    unpauseAnimations?: () => void;
};

/**
 * Fixed-size, windowed icon grid. Only visible rows plus a small overscan are
 * attached to the DOM. Off-screen SVG/CSS animations are paused and removed
 * rows are unobserved so long browsing sessions stay bounded.
 */
export class VirtualizedIconGrid<T> {
    private readonly container: HTMLElement;
    private readonly itemSize: number;
    private readonly gap: number;
    private readonly overscanRows: number;
    private readonly renderItem: (item: T, cell: HTMLElement) => void;
    private readonly viewportEl: HTMLElement;
    private readonly renderedCells = new Map<number, HTMLElement>();

    private items: T[] = [];
    private columns = 1;
    private lastStepX = 0;
    private frame: number | null = null;
    private emptyEl: HTMLElement | null = null;
    private destroyed = false;
    private resizeObserver: ResizeObserver | null = null;
    private intersectionObserver: IntersectionObserver | null = null;
    private viewportHeightCss = '0px';

    constructor(options: VirtualizedIconGridOptions<T>) {
        this.container = options.container;
        this.itemSize = Math.max(1, options.itemSize);
        this.gap = Math.max(0, options.gap);
        this.overscanRows = Math.max(0, options.overscanRows ?? 2);
        this.renderItem = options.renderItem;

        this.container.empty();
        this.container.setCssStyles({ display: 'block', position: 'relative' });
        this.viewportEl = this.container.createDiv({ cls: 'cf-icon-grid-viewport' });
        this.viewportEl.setCssStyles({ position: 'relative', width: '100%' });

        this.container.addEventListener('scroll', this.handleScroll, { passive: true });

        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => {
                this.cachedContentWidth = null;
                this.cachedClientHeight = null;
                this.scheduleRender();
            });
            this.resizeObserver.observe(this.container);
        }

        if (typeof IntersectionObserver !== 'undefined') {
            this.intersectionObserver = new IntersectionObserver((entries) => {
                for (const entry of entries) {
                    this.setCellAnimationState(entry.target as HTMLElement, entry.isIntersecting);
                }
            }, { root: this.container, rootMargin: '0px', threshold: 0.01 });
        }
    }

    public setItems(items: T[], emptyMessage = '', resetScroll = true): void {
        if (this.destroyed) return;
        this.items = items;
        this.clearRenderedCells();
        this.emptyEl?.remove();
        this.emptyEl = null;
        if (resetScroll) this.container.scrollTop = 0;

        if (items.length === 0 && emptyMessage) {
            this.emptyEl = this.viewportEl.createDiv({ cls: 'cf-no-icons', text: emptyMessage });
            this.emptyEl.setCssStyles({ padding: '20px', color: 'var(--text-muted)', fontStyle: 'italic' });
        }
        this.render();
    }

    /** Re-renders only the currently mounted rows, e.g. after selection changes. */
    public refreshVisible(): void {
        if (this.destroyed) return;
        this.clearRenderedCells();
        this.render();
    }

    public getRenderedCount(): number {
        return this.renderedCells.size;
    }

    public destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        if (this.frame !== null) {
            this.getWindow().cancelAnimationFrame(this.frame);
            this.frame = null;
        }
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.intersectionObserver?.disconnect();
        this.intersectionObserver = null;
        this.container.removeEventListener('scroll', this.handleScroll);
        this.clearRenderedCells();
        this.emptyEl?.remove();
        this.emptyEl = null;
        this.viewportEl.remove();
        this.items = [];
    }

    private getWindow(): Window {
        return this.container.ownerDocument.defaultView || window;
    }

    private handleScroll = (): void => {
        this.scheduleRender();
    };

    private scheduleRender(): void {
        if (this.destroyed || this.frame !== null) return;
        this.frame = this.getWindow().requestAnimationFrame(() => {
            this.frame = null;
            this.render();
        });
    }

    private cachedContentWidth: number | null = null;
    private cachedClientHeight: number | null = null;
    private cellSvgs = new WeakMap<HTMLElement, NodeListOf<AnimatedSvg>>();

    private getContentWidth(): number {
        if (this.cachedContentWidth !== null) return this.cachedContentWidth;
        const view = this.getWindow();
        const style = view.getComputedStyle(this.container);
        const horizontalPadding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
        this.cachedContentWidth = Math.max(0, this.container.clientWidth - horizontalPadding);
        this.cachedClientHeight = this.container.clientHeight;
        return this.cachedContentWidth;
    }

    private render(): void {
        if (this.destroyed) return;

        const contentWidth = this.getContentWidth();
        const clientHeight = this.cachedClientHeight ?? this.container.clientHeight;
        const windowGeometry = calculateVirtualGridWindow(
            this.items.length,
            this.container.scrollTop,
            clientHeight,
            contentWidth,
            this.itemSize,
            this.gap,
            this.overscanRows
        );

        const columnsChanged = windowGeometry.columns !== this.columns;
        this.columns = windowGeometry.columns;
        const stepX = this.columns > 1 && contentWidth > this.columns * this.itemSize
            ? (contentWidth - this.itemSize) / (this.columns - 1)
            : (this.itemSize + this.gap);
        const stepXChanged = stepX !== this.lastStepX;
        this.lastStepX = stepX;

        const height = `${windowGeometry.totalHeight}px`;
        if (this.viewportHeightCss !== height) {
            this.viewportHeightCss = height;
            this.viewportEl.setCssProps({ '--cf-icon-grid-height': height });
        }

        if (columnsChanged) this.clearRenderedCells();
        if (this.items.length === 0) return;

        for (const [index, cell] of this.renderedCells) {
            if (index < windowGeometry.startIndex || index >= windowGeometry.endIndex) {
                this.removeCell(index, cell);
            } else if (stepXChanged && !columnsChanged) {
                const row = Math.floor(index / this.columns);
                const column = index % this.columns;
                cell.setCssStyles({
                    transform: `translate(${Math.round(column * stepX)}px, ${row * (this.itemSize + this.gap)}px)`
                });
            }
        }

        for (let index = windowGeometry.startIndex; index < windowGeometry.endIndex; index++) {
            if (this.renderedCells.has(index)) continue;

            const cell = this.viewportEl.createDiv();
            const row = Math.floor(index / this.columns);
            const column = index % this.columns;
            cell.setCssStyles({
                position: 'absolute',
                left: '0px',
                top: '0px',
                width: `${this.itemSize}px`,
                height: `${this.itemSize}px`,
                boxSizing: 'border-box',
                transform: `translate(${Math.round(column * stepX)}px, ${row * (this.itemSize + this.gap)}px)`
            });

            this.renderItem(this.items[index], cell);
            this.renderedCells.set(index, cell);
            this.observeCell(cell);
        }
    }

    private observeCell(cell: HTMLElement): void {
        if (!this.intersectionObserver) {
            this.setCellAnimationState(cell, true);
            return;
        }
        this.setCellAnimationState(cell, false);
        this.intersectionObserver.observe(cell);
    }

    private setCellAnimationState(cell: HTMLElement, isVisible: boolean): void {
        cell.classList.toggle('cf-icon-grid-offscreen', !isVisible);
        let svgElements = this.cellSvgs.get(cell);
        if (!svgElements) {
            svgElements = cell.querySelectorAll<AnimatedSvg>('svg');
            this.cellSvgs.set(cell, svgElements);
        }
        for (let i = 0; i < svgElements.length; i++) {
            const svg = svgElements[i];
            try {
                if (isVisible) svg.unpauseAnimations?.();
                else svg.pauseAnimations?.();
            } catch {
                // Some SVG implementations do not expose SMIL playback controls.
            }
        }
    }

    private removeCell(index: number, cell: HTMLElement): void {
        this.intersectionObserver?.unobserve(cell);
        this.setCellAnimationState(cell, false);
        cell.remove();
        this.renderedCells.delete(index);
    }

    private clearRenderedCells(): void {
        for (const [index, cell] of this.renderedCells) {
            this.removeCell(index, cell);
        }
        this.renderedCells.clear();
    }
}
