import { StyleResolver } from '../../core/StyleResolver';
import * as obsidian from 'obsidian';
import { t } from '../../lang/helpers';
import { DividerManager } from '../../core/DividerManager';
import { FolderStyle, IColorfulFoldersPlugin } from '../../common/types';
import { IconPickerModal } from './IconPickerModal';
import { HoverMessageModal } from './HoverMessageModal';
import { createVisualColorPicker } from '../components/ColorPicker';
import { parseColorToHexAlpha, hexAlphaToRgba, hexToRgbObj, normalizeVaultPath } from '../../common/utils';

export class DividerModal extends obsidian.Modal {
    plugin: IColorfulFoldersPlugin;
    item: obsidian.TAbstractFile;
    path: string;
    config: {
        name: string;
        color: string;
        alignment: string;
        lineStyle: string;
        icon: string;
        isUpper: boolean;
        useGlass: boolean;
        iconPosition: 'left' | 'right' | 'both';
        pillMode: 'on' | 'off';
        pillColor: string;
        description: string;
        paddingLeft: number;
        paddingRight: number;
    };
    originalStyle: FolderStyle | string | undefined;
    isSaved = false;
    _headerIconWrap!: HTMLElement;
    _previewIconEl!: HTMLElement;
    private _previewBarEl?: HTMLElement;
    private _liveSyncTimeout: number | null = null;

    constructor(app: obsidian.App, plugin: IColorfulFoldersPlugin, item: obsidian.TAbstractFile) {
        super(app);
        this.plugin = plugin;
        this.item = item;
        this.path = normalizeVaultPath(item.path);

        this.originalStyle = this.plugin.settings.customFolderColors?.[this.path];
        let existingStyle: FolderStyle = {};
        if (typeof this.originalStyle === 'string') {
            existingStyle = { hex: this.originalStyle };
        } else if (this.originalStyle) {
            existingStyle = this.originalStyle;
        }

        const eff = StyleResolver.getEffectiveStyle(item, this.plugin);
        const defaultColor = eff.hex;
        const defaultIcon = existingStyle.icon || eff.icon || eff.iconId || "";

        this.config = {
            name: existingStyle.dividerText || item.name,
            color: existingStyle.dividerColor || defaultColor,
            alignment: existingStyle.dividerAlignment || "center",
            lineStyle: existingStyle.dividerLineStyle || "global",
            icon: existingStyle.dividerIcon !== undefined ? existingStyle.dividerIcon : defaultIcon,
            isUpper: existingStyle.dividerUpper !== undefined ? existingStyle.dividerUpper : true,
            useGlass: existingStyle.dividerGlass !== undefined ? existingStyle.dividerGlass : true,
            iconPosition: existingStyle.dividerIconPosition || "left",
            pillMode: existingStyle.dividerPillMode === 'off' ? 'off' : 'on',
            pillColor: existingStyle.dividerPillColor || "",
            description: existingStyle.dividerDescription || "",
            paddingLeft: existingStyle.dividerLinePaddingLeft ?? this.plugin.settings.dividerLinePaddingLeft ?? 8,
            paddingRight: existingStyle.dividerLinePaddingRight ?? this.plugin.settings.dividerLinePaddingRight ?? 8
        };
    }

    onOpen() {
        DividerManager.closeActivePopover();
        const { contentEl, modalEl } = this;
        contentEl.empty();
        modalEl.addClass("cf-divider-modal");

        /* ── Header + Live Preview Strip ── */
        const header = contentEl.createDiv({ cls: "cf-dm-header" });
        const headerTop = header.createDiv({ cls: "cf-dm-header-top" });

        const iconContainer = headerTop.createDiv({ cls: "cf-dm-header-icon" });
        iconContainer.setCssStyles({ backgroundColor: this.config.color });
        this._headerIconWrap = iconContainer;
        this._previewIconEl = iconContainer.createDiv();
        this._refreshHeaderIcon();

        const titleWrap = headerTop.createDiv({ cls: "cf-dm-header-titles" });
        titleWrap.createDiv({ text: t("modal.divider.subtitle"), cls: "cf-dm-title" });
        titleWrap.createDiv({ text: t("modal.divider.organizing", { name: this.item.name }), cls: "cf-dm-subtitle" });

        this._previewBarEl = header.createDiv({ cls: "cf-dm-preview-bar" });
        this._refreshLivePreview();

        /* ── Responsive 2-Column Body (1-Column on Mobile) ── */
        const body = contentEl.createDiv({ cls: "cf-dm-body" });
        const grid = body.createDiv({ cls: "cf-dm-grid" });
        const leftCol = grid.createDiv({ cls: "cf-dm-col" });
        const rightCol = grid.createDiv({ cls: "cf-dm-col" });

        /* ── Left Card 1: Label & Alignment ── */
        const labelCard = leftCol.createDiv({ cls: "cf-dm-card" });
        labelCard.createEl("h4", { text: t("section.label_and_appearance"), cls: "cf-dm-card-title" });

        const nameField = labelCard.createDiv({ cls: "cf-dm-field" });
        nameField.createDiv({ text: t("modal.divider.text_label"), cls: "cf-dm-label" });
        const nameInput = nameField.createEl("input", {
            type: "text",
            cls: "cf-dm-input",
            placeholder: t("modal.divider.text_placeholder"),
            value: this.config.name
        });
        nameInput.addEventListener("input", () => {
            this.config.name = nameInput.value;
            this._refreshLivePreview();
            this._liveSync();
        });

        const alignRow = labelCard.createDiv({ cls: "cf-dm-field-row" });
        const alignSeg = this.createSegmentedControl(
            alignRow,
            [
                { value: "left", label: t("settings.option.left"), icon: "align-left" },
                { value: "center", label: t("settings.option.center"), icon: "align-center" },
                { value: "right", label: t("settings.option.right"), icon: "align-right" }
            ],
            this.config.alignment,
            (val) => {
                this.config.alignment = val;
                this._refreshLivePreview();
                this._liveSync();
            }
        );
        alignSeg.setCssStyles({ flex: "1" });

        const upperBtn = alignRow.createEl("button", {
            type: "button",
            cls: `cf-dm-upper-btn${this.config.isUpper ? " is-active" : ""}`
        });
        obsidian.setIcon(upperBtn, "case-upper");
        upperBtn.setAttribute("aria-label", t("modal.divider.uppercase"));
        upperBtn.setAttribute("title", t("modal.divider.uppercase"));
        upperBtn.onclick = () => {
            this.config.isUpper = !this.config.isUpper;
            upperBtn.classList.toggle("is-active", this.config.isUpper);
            this._refreshLivePreview();
            this._liveSync();
        };

        /* ── Left Card 2: Icon & Hover Message ── */
        const iconCard = leftCol.createDiv({ cls: "cf-dm-card" });
        iconCard.createEl("h4", { text: t("section.icon_settings"), cls: "cf-dm-card-title" });

        const iconRow = iconCard.createDiv({ cls: "cf-dm-icon-controls" });
        const pickBtn = iconRow.createEl("button", { type: "button", cls: "cf-dm-icon-pick-btn" });
        pickBtn.setAttribute("aria-label", t("modal.divider.pick_icon"));
        pickBtn.setAttribute("title", t("modal.divider.pick_icon"));

        const updatePickBtnVisuals = (selectedId: string) => {
            pickBtn.empty();
            this.renderIconInto(pickBtn, selectedId || "image-plus", "16px");
        };
        updatePickBtnVisuals(this.config.icon);

        pickBtn.onclick = () => {
            new IconPickerModal(this.app, this.plugin, this.config.icon, (selectedId: string) => {
                this.config.icon = selectedId;
                updatePickBtnVisuals(selectedId);
                this._refreshHeaderIcon();
                this._refreshLivePreview();
                this._liveSync();
            }).open();
        };

        const clearBtn = iconRow.createEl("button", { type: "button", cls: "cf-dm-icon-clear-btn" });
        obsidian.setIcon(clearBtn, "x");
        clearBtn.setAttribute("aria-label", t("modal.divider.clear_icon"));
        clearBtn.setAttribute("title", t("modal.divider.clear_icon"));
        clearBtn.onclick = () => {
            this.config.icon = "";
            updatePickBtnVisuals("");
            this._refreshHeaderIcon();
            this._refreshLivePreview();
            this._liveSync();
        };

        const posSeg = this.createSegmentedControl(
            iconRow,
            [
                { value: "left", label: t("settings.option.left"), icon: "panel-left" },
                { value: "right", label: t("settings.option.right"), icon: "panel-right" },
                { value: "both", label: t("settings.option.both_sides"), icon: "columns-2" }
            ],
            this.config.iconPosition,
            (val) => {
                this.config.iconPosition = val as 'left' | 'right' | 'both';
                this._refreshLivePreview();
                this._liveSync();
            }
        );
        posSeg.setCssStyles({ flex: "1", minWidth: "120px" });

        /* Hover Message (inside same card to keep desktop zero-scroll) */
        const hoverRow = iconCard.createDiv({ cls: "cf-dm-field-row" });
        const hoverLabelWrap = hoverRow.createDiv();
        hoverLabelWrap.createDiv({ text: t("modal.divider.hover_message"), cls: "cf-dm-label" });
        const hoverStatus = hoverLabelWrap.createDiv({
            text: this.config.description ? t("modal.divider.hover_message.desc") : t("modal.divider.add_message"),
            cls: "cf-dm-sublabel"
        });
        const hoverBtn = hoverRow.createEl("button", {
            type: "button",
            cls: "mod-cta",
            text: this.config.description ? t("modal.divider.edit_message") : t("modal.divider.add_message")
        });
        hoverBtn.setCssStyles({ flexShrink: "0" });
        hoverBtn.onclick = () => {
            new HoverMessageModal(this.app, this.plugin, this.path, this.config.description, (newVal) => {
                this.config.description = newVal;
                hoverBtn.setText(newVal ? t("modal.divider.edit_message") : t("modal.divider.add_message"));
                hoverStatus.setText(newVal ? t("modal.divider.hover_message.desc") : t("modal.divider.add_message"));
                this._liveSync();
            }).open();
        };

        /* ── Right Card 1: Divider Color ── */
        const colorCard = rightCol.createDiv({ cls: "cf-dm-card" });
        colorCard.createEl("h4", { text: t("section.divider_color"), cls: "cf-dm-card-title" });
        const cpCont = colorCard.createDiv({ cls: "cf-dm-vcp-host" });
        createVisualColorPicker(cpCont, this.config.color, (hex) => {
            this.config.color = hex;
            this._headerIconWrap.setCssStyles({ backgroundColor: hex });
            this._refreshLivePreviewColorsOnly();
            this._liveSync();
        }, { showAlpha: false, skipInitialChange: true });

        /* ── Right Card 2: Style & Shape ── */
        const styleCard = rightCol.createDiv({ cls: "cf-dm-card" });
        styleCard.createEl("h4", { text: t("section.style_and_shape"), cls: "cf-dm-card-title" });

        const pairRow = styleCard.createDiv({ cls: "cf-dm-pair-row" });

        const pillField = pairRow.createDiv({ cls: "cf-dm-field" });
        pillField.createDiv({ text: t("modal.divider.pill_mode"), cls: "cf-dm-label" });
        const pillDrop = new obsidian.DropdownComponent(pillField);
        pillDrop.selectEl.addClass("cf-dm-select");
        pillDrop.addOption("on", t("common.on"))
            .addOption("off", t("common.off"))
            .setValue(this.config.pillMode);

        const lineField = pairRow.createDiv({ cls: "cf-dm-field" });
        lineField.createDiv({ text: t("modal.divider.line_style"), cls: "cf-dm-label" });
        const lineDrop = new obsidian.DropdownComponent(lineField);
        lineDrop.selectEl.addClass("cf-dm-select");
        lineDrop.addOption("global", t("modal.divider.line_style_global"))
            .addOption("solid", t("settings.option.solid"))
            .addOption("dashed", t("settings.option.dashed"))
            .addOption("dotted", t("settings.option.dotted"))
            .addOption("double", "Double")
            .addOption("groove", "Groove")
            .addOption("none", t("settings.option.none"))
            .setValue(this.config.lineStyle)
            .onChange(v => {
                this.config.lineStyle = v;
                this._refreshLivePreview();
                this._liveSync();
            });

        /* Pill background color row (shown when Pill mode === 'on') */
        const pillBgWrap = styleCard.createDiv({ cls: "cf-dm-field" });
        pillBgWrap.setCssStyles({ display: this.config.pillMode === "on" ? "flex" : "none" });
        pillBgWrap.createDiv({ text: t("modal.divider.pill_bg_color"), cls: "cf-dm-label" });
        const pillBgRow = pillBgWrap.createDiv({ cls: "cf-dm-pill-bg-row" });

        let pPickerWrap: HTMLElement | null = null;
        const pPaletteBtn = pillBgRow.createEl("button", { type: "button", cls: "cf-dm-icon-clear-btn" });
        obsidian.setIcon(pPaletteBtn, "palette");
        pPaletteBtn.setAttribute("title", t("common.open_visual_color_picker"));

        const pInput = pillBgRow.createEl("input", {
            type: "text",
            cls: "cf-dm-input",
            placeholder: t("modal.divider.inherit_folder_color"),
            value: this.config.pillColor || ""
        });
        pInput.setCssStyles({ flex: "1" });

        const pColorBox = pillBgRow.createDiv({ cls: "cf-dm-pill-swatch" });
        pColorBox.setCssStyles({ backgroundColor: this.config.pillColor || "transparent" });

        pInput.addEventListener("input", () => {
            this.config.pillColor = pInput.value;
            pColorBox.setCssStyles({ backgroundColor: pInput.value || "transparent" });
            this._refreshLivePreview();
            this._liveSync();
        });

        pPaletteBtn.onclick = () => {
            if (pPickerWrap) {
                pPickerWrap.remove();
                pPickerWrap = null;
                return;
            }
            pPickerWrap = pillBgWrap.createDiv({ cls: "cf-dm-pill-picker-pop" });
            const current = parseColorToHexAlpha(this.config.pillColor);
            createVisualColorPicker(pPickerWrap, current.hex, (hex, alpha) => {
                const rgba = hexAlphaToRgba(hex, alpha);
                this.config.pillColor = rgba;
                pInput.value = rgba;
                pColorBox.setCssStyles({ backgroundColor: rgba });
                this._refreshLivePreviewColorsOnly();
                this._liveSync();
            }, { showAlpha: true, initialAlpha: current.alpha, skipInitialChange: true });
        };

        /* Glassmorphism compact toggle */
        const glassRow = styleCard.createDiv({ cls: "cf-dm-toggle-row" });
        glassRow.setCssStyles({ display: this.config.pillMode === "on" ? "flex" : "none" });
        glassRow.createDiv({ text: t("modal.divider.glassmorphism"), cls: "cf-dm-label" });
        const glassToggle = new obsidian.ToggleComponent(glassRow);
        glassToggle.setValue(this.config.useGlass).onChange(v => {
            this.config.useGlass = v;
            this._refreshLivePreview();
            this._liveSync();
        });

        pillDrop.onChange(v => {
            this.config.pillMode = v as 'on' | 'off';
            const isOn = this.config.pillMode === "on";
            pillBgWrap.setCssStyles({ display: isOn ? "flex" : "none" });
            glassRow.setCssStyles({ display: isOn ? "flex" : "none" });
            this._refreshLivePreview();
            this._liveSync();
        });

        /* Side-by-side Left / Right line gaps */
        const gapPair = styleCard.createDiv({ cls: "cf-dm-pair-row" });
        this.createCompactSlider(gapPair, t("modal.divider.line_gap_left"), this.config.paddingLeft, (val) => {
            this.config.paddingLeft = val;
            this._refreshLivePreview();
            this._liveSync();
        });
        this.createCompactSlider(gapPair, t("modal.divider.line_gap_right"), this.config.paddingRight, (val) => {
            this.config.paddingRight = val;
            this._refreshLivePreview();
            this._liveSync();
        });

        /* ── Footer ── */
        const footer = contentEl.createDiv({ cls: "cf-dm-footer" });

        const removeBtn = footer.createEl("button", {
            type: "button",
            text: t("modal.divider.remove_divider"),
            cls: "cf-dm-remove-btn"
        });
        removeBtn.onclick = async () => {
            this.isSaved = true;
            const style = this.plugin.settings.customFolderColors[this.path];
            let styleObj: FolderStyle = {};
            if (typeof style === 'string') styleObj = { hex: style };
            else if (style) styleObj = style;

            styleObj.hasDivider = false;
            delete styleObj.dividerText;
            delete styleObj.dividerColor;
            delete styleObj.dividerIcon;
            delete styleObj.dividerIconColor;
            delete styleObj.dividerAlignment;
            delete styleObj.dividerLineStyle;
            delete styleObj.dividerUpper;
            delete styleObj.dividerGlass;
            delete styleObj.dividerIconPosition;
            delete styleObj.dividerPillMode;
            delete styleObj.dividerDescription;

            this.plugin.settings.customFolderColors[this.path] = styleObj;
            await this.plugin.saveSettings();
            void this.plugin.generateStyles();
            this.plugin.dividerManager.syncDividers();
            this.close();
        };

        const rightGroup = footer.createDiv({ cls: "cf-dm-footer-actions" });
        const cancelBtn = rightGroup.createEl("button", { type: "button", text: t("common.cancel") });
        cancelBtn.onclick = () => this.close();

        const saveBtn = rightGroup.createEl("button", { type: "button", text: t("modal.divider.save"), cls: "mod-cta" });
        saveBtn.onclick = async () => {
            this.isSaved = true;
            const style = this.plugin.settings.customFolderColors[this.path];
            let styleObj: FolderStyle = {};
            if (typeof style === 'string') styleObj = { hex: style };
            else if (style) styleObj = style;

            styleObj.dividerText = this.config.name;
            styleObj.dividerColor = this.config.color;
            styleObj.dividerAlignment = this.config.alignment;
            styleObj.dividerLineStyle = this.config.lineStyle;
            styleObj.dividerUpper = this.config.isUpper;
            styleObj.dividerGlass = this.config.useGlass;
            styleObj.dividerIcon = this.config.icon;
            delete styleObj.dividerIconColor;
            styleObj.dividerIconPosition = this.config.iconPosition;
            styleObj.dividerPillMode = this.config.pillMode;
            styleObj.dividerPillColor = this.config.pillColor;
            styleObj.dividerDescription = this.config.description;
            styleObj.dividerLinePaddingLeft = this.config.paddingLeft;
            styleObj.dividerLinePaddingRight = this.config.paddingRight;
            styleObj.hasDivider = true;

            this.plugin.settings.customFolderColors[this.path] = styleObj;
            await this.plugin.saveSettings();
            void this.plugin.generateStyles();
            this.plugin.dividerManager.syncDividers();
            this.close();
        };
    }

    private createSegmentedControl(
        parent: HTMLElement,
        options: Array<{ value: string; label: string; icon?: string }>,
        initialValue: string,
        onChange: (val: string) => void
    ): HTMLElement {
        const seg = parent.createDiv({ cls: "cf-dm-segmented" });
        const buttons: HTMLButtonElement[] = [];

        for (const opt of options) {
            const btn = seg.createEl("button", {
                type: "button",
                cls: `cf-dm-seg-btn${opt.value === initialValue ? " is-active" : ""}`
            });
            if (opt.icon) {
                obsidian.setIcon(btn, opt.icon);
                btn.setAttribute("aria-label", opt.label);
                btn.setAttribute("title", opt.label);
            } else {
                btn.setText(opt.label);
            }
            btn.onclick = () => {
                for (const b of buttons) b.classList.remove("is-active");
                btn.classList.add("is-active");
                onChange(opt.value);
            };
            buttons.push(btn);
        }
        return seg;
    }

    private createCompactSlider(
        parent: HTMLElement,
        label: string,
        initialValue: number,
        onChange: (val: number) => void
    ): void {
        const wrap = parent.createDiv({ cls: "cf-dm-slider-wrap" });
        const head = wrap.createDiv({ cls: "cf-dm-slider-head" });
        head.createSpan({ text: label, cls: "cf-dm-label" });
        const valEl = head.createSpan({ text: `${initialValue}px`, cls: "cf-dm-slider-val" });

        const slider = new obsidian.SliderComponent(wrap);
        slider.sliderEl.addClass("cf-dm-slider");
        slider.setLimits(-10, 40, 1)
            .setValue(initialValue)
            .onChange(v => {
                valEl.setText(`${v}px`);
                onChange(v);
            });
    }

    private renderIconInto(target: HTMLElement, iconId: string, sizePx: string): void {
        if (!iconId) {
            obsidian.setIcon(target, "image-plus");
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
                const svgEl = frag.querySelector("svg");
                if (svgEl) {
                    svgEl.removeAttribute("width");
                    svgEl.removeAttribute("height");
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
            const svg = target.querySelector("svg") as unknown as HTMLElement | null;
            if (svg) svg.setCssStyles({ width: sizePx, height: sizePx });
        } catch {
            obsidian.setIcon(target, "image-plus");
        }
    }

    private _refreshLivePreviewColorsOnly(): void {
        const bar = this._previewBarEl;
        if (!bar) return;
        const rgb = hexToRgbObj(this.config.color);
        const defaultPillBg = rgb ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.14)` : "rgba(var(--interactive-accent-rgb), 0.14)";
        bar.setCssProps({
            "--cf-dm-color": this.config.color,
            "--cf-dm-pill-bg": this.config.pillColor || defaultPillBg
        });
    }

    private _refreshLivePreview(): void {
        const bar = this._previewBarEl;
        if (!bar) return;
        bar.empty();

        const effectiveLineStyle =
            this.config.lineStyle === "global"
                ? (this.plugin.settings.dividerLineStyle || "solid")
                : this.config.lineStyle;

        const showLeftLine = effectiveLineStyle !== "none" && this.config.alignment !== "left";
        const showRightLine = effectiveLineStyle !== "none" && this.config.alignment !== "right";

        this._refreshLivePreviewColorsOnly();

        if (showLeftLine) {
            const leftLine = bar.createDiv({ cls: "cf-dm-preview-line" });
            leftLine.setCssStyles({
                borderTopStyle: effectiveLineStyle,
                marginRight: `${Math.max(0, this.config.paddingLeft)}px`
            });
        }

        const chipClasses = ["cf-dm-preview-chip"];
        if (this.config.pillMode === "on") {
            chipClasses.push("is-pill");
            if (this.config.useGlass) chipClasses.push("is-glass");
        }
        const chip = bar.createDiv({ cls: chipClasses.join(" ") });

        if (this.config.icon && (this.config.iconPosition === "left" || this.config.iconPosition === "both")) {
            const ic = chip.createSpan({ cls: "cf-dm-preview-icon" });
            this.renderIconInto(ic, this.config.icon, "13px");
        }

        const label = chip.createSpan({
            text: this.config.name || this.item.name,
            cls: `cf-dm-preview-chip-label${this.config.isUpper ? " is-upper" : ""}`
        });
        if (!this.config.name && !this.item.name) label.setText("Section");

        if (this.config.icon && (this.config.iconPosition === "right" || this.config.iconPosition === "both")) {
            const ic = chip.createSpan({ cls: "cf-dm-preview-icon" });
            this.renderIconInto(ic, this.config.icon, "13px");
        }

        if (showRightLine) {
            const rightLine = bar.createDiv({ cls: "cf-dm-preview-line" });
            rightLine.setCssStyles({
                borderTopStyle: effectiveLineStyle,
                marginLeft: `${Math.max(0, this.config.paddingRight)}px`
            });
        }
    }

    _liveSync() {
        if (this._liveSyncTimeout) window.clearTimeout(this._liveSyncTimeout);
        this._liveSyncTimeout = window.setTimeout(() => {
            const style = StyleResolver.getStyle(this.plugin, this.path) || {};
            const tempStyle: FolderStyle = {
                ...style,
                dividerText: this.config.name,
                dividerColor: this.config.color,
                dividerAlignment: this.config.alignment,
                dividerLineStyle: this.config.lineStyle,
                dividerUpper: this.config.isUpper,
                dividerGlass: this.config.useGlass,
                dividerIcon: this.config.icon,
                dividerIconPosition: this.config.iconPosition,
                dividerPillMode: this.config.pillMode,
                dividerPillColor: this.config.pillColor,
                dividerDescription: this.config.description,
                dividerLinePaddingLeft: this.config.paddingLeft,
                dividerLinePaddingRight: this.config.paddingRight,
                hasDivider: true
            };
            delete tempStyle.dividerIconColor;
            this.plugin.settings.customFolderColors[this.path] = tempStyle;
            this.plugin.dividerManager.syncDividers();
        }, 50);
    }

    _refreshHeaderIcon() {
        if (!this._previewIconEl) return;
        this._previewIconEl.empty();
        const iconId = this.config.icon || "separator-horizontal";
        this.renderIconInto(this._previewIconEl, iconId, "18px");
    }

    onClose() {
        if (this._liveSyncTimeout) {
            window.clearTimeout(this._liveSyncTimeout);
            this._liveSyncTimeout = null;
        }
        if (!this.isSaved) {
            if (this.originalStyle) {
                this.plugin.settings.customFolderColors[this.path] = this.originalStyle;
            } else {
                delete this.plugin.settings.customFolderColors[this.path];
            }
            this.plugin.dividerManager.syncDividers();
        }
        this.contentEl.empty();
    }
}
