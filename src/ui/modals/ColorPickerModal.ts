import { StyleResolver } from '../../core/StyleResolver';
import * as obsidian from 'obsidian';
import { FolderStyle, EffectiveStyle, IColorfulFoldersPlugin } from '../../common/types';
import { createVisualColorPicker } from '../components/ColorPicker';
import { hexToRgbObj, adjustBrightnessRgb, normalizeVaultPath } from '../../common/utils';
import { ColorResolver, isDarkMode } from '../../core/ColorResolver';
import { RainbowManager } from '../../core/RainbowManager';
import { IconPackIndex } from '../../core/IconPackIndex';
import { t } from '../../lang/helpers';
import { LRUCache } from '../../common/LRUCache';
import { VirtualizedIconGrid } from '../components/VirtualizedIconGrid';



export class ColorPickerModal extends obsidian.Modal {
plugin: IColorfulFoldersPlugin;
item: obsidian.TAbstractFile;
isFolder: boolean;
focusSection: string | null;
folderStyle: EffectiveStyle & FolderStyle;
activeTab: string;
_headerIconWrap: HTMLElement;
_tabBtns: Record<string, HTMLElement>;
_tabPanels: Record<string, HTMLElement>;
    _prevIconWrap: HTMLElement;
    _prevLabel: HTMLElement;
    _prevBar: HTMLElement;
    _updatePreview: () => void;
_curIconNameEl: HTMLElement;
_curIconBox: HTMLElement;
_headerIconSize: number;
_prevIconSize: number;
_addToRecentlyUsed: (iconId: string) => Promise<void>;
modifiedFields: Set<string>;
	private virtualGrid: VirtualizedIconGrid<string> | null = null;
	private searchTimeout: number | null = null;

    constructor(app: obsidian.App, plugin: IColorfulFoldersPlugin, item: obsidian.TAbstractFile, focusSection: string | null = null) {
        super(app);
        this.modifiedFields = new Set<string>();
        this.plugin = plugin;
        this.item = item;
        this.isFolder = item instanceof obsidian.TFolder;
        this.focusSection = focusSection; // 'icon' | 'color' | 'background' | null

        // Initialize style - pre-fill from current appearance if no custom style exists
        const effective = StyleResolver.getEffectiveStyle(this.item, this.plugin) || {
            hex: "#eb6f92", textColor: "", iconColor: "", isBold: this.isFolder, isItalic: false,
            opacity: 1.0, applyToSubfolders: false, applyToFiles: false, iconId: "", expandedIconId: "", activeIconId: ""
        };
        const existing = (StyleResolver.getStyle(this.plugin, this.item.path) || {});
        
        // Merge: effective provides the "live" fallback, existing provides the user's explicit overrides
        this.folderStyle = { ...effective, ...existing };
        
        // --- HARDENING: Ensure hex colors are actually hex strings ---
        if (!this.folderStyle.hex || typeof this.folderStyle.hex !== 'string' || !this.folderStyle.hex.startsWith('#')) {
            this.folderStyle.hex = (effective && effective.hex && effective.hex.startsWith('#')) ? effective.hex : "#eb6f92";
        }
        if (this.folderStyle.iconColor && (typeof this.folderStyle.iconColor !== 'string' || !this.folderStyle.iconColor.startsWith('#'))) {
            delete this.folderStyle.iconColor;
        }
        if (this.folderStyle.textColor && (typeof this.folderStyle.textColor !== 'string' || !this.folderStyle.textColor.startsWith('#'))) {
            delete this.folderStyle.textColor;
        }

        // Ensure some defaults
        if (this.folderStyle.isBold === undefined && this.isFolder) this.folderStyle.isBold = true;
        if (this.folderStyle.opacity === undefined) this.folderStyle.opacity = 1.0;
        this.activeTab = (this.focusSection === 'icon') ? 'icon' : 'appearance';
    }

    onOpen() {
        const { contentEl, modalEl } = this;
        this.virtualGrid?.destroy();
        this.virtualGrid = null;
        if (this.searchTimeout !== null) {
            window.clearTimeout(this.searchTimeout);
            this.searchTimeout = null;
        }
        contentEl.empty();
        modalEl.setCssStyles({
            maxWidth: "580px",
            width: "min(580px, 95vw)",
            maxHeight: "88vh",
            overflowY: "auto"
        });

        // ── TOP TAB NAVIGATION BAR ──────────────────────────────────────────
        const tabs = [
            { id: "appearance", label: t("modal.color_picker.tab.appearance"), icon: "palette" },
            { id: "icon", label: t("modal.color_picker.tab.icons"), icon: "smile" },
            ...(this.isFolder ? [{ id: "inherit", label: t("modal.color_picker.tab.inheritance"), icon: "git-branch" }] : []),
            { id: "presets", label: t("modal.color_picker.tab.presets"), icon: "layers" }
        ];

        const tabBar = contentEl.createDiv({ cls: "cf-tab-bar" });
        tabBar.setCssStyles({
            display: "flex", justifyContent: "center", alignItems: "center", gap: "8px",
            padding: "16px 20px 14px", borderBottom: "1px solid var(--background-modifier-border)"
        });



        // Live mini-preview bar (Sticky at the top, outside scrollable tab panels)
        const prev = contentEl.createDiv({ cls: "cf-preview-bar" });
        this._prevBar = prev;
        
        let initialBg = "var(--background-secondary)";
        let initialBorder = "1px solid var(--background-modifier-border)";
        if (this.folderStyle.hex) {
            const rgb = hexToRgbObj(this.folderStyle.hex);
            if (rgb) {
                const opacity = this.folderStyle.opacity !== undefined ? this.folderStyle.opacity : 0.20;
                initialBg = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`;
                initialBorder = `1px solid rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.25)`;
            }
        }
        
        const initialBr = this.folderStyle.borderRadius !== undefined ? this.folderStyle.borderRadius : (this.plugin.settings.folderBorderRadius ?? 6);
        prev.setCssStyles({
            display: "flex", alignItems: "center", gap: "10px",
            padding: "10px 14px", borderRadius: `${initialBr}px`, margin: "12px 20px 4px",
            backgroundColor: initialBg, border: initialBorder
        });
        const prevIconWrap = prev.createDiv();
        prevIconWrap.setCssStyles({
            width: "28px", height: "28px", borderRadius: "6px", flexShrink: "0",
            backgroundColor: "transparent", display: "flex", alignItems: "center", justifyContent: "center"
        });
        obsidian.setIcon(prevIconWrap, this.folderStyle.iconId || (this.isFolder ? "folder" : "file"));

        let initialTextCol = this.folderStyle.textColor;
        let initialBgGradient = "";
        
        const gradAngle = this.plugin.settings.rainbowGradientAngle ?? 90;
        const isDarkTheme = isDarkMode();
        if (this.folderStyle.textGradient && initialTextCol && this.folderStyle.textGradientEnd) {
            const stops = RainbowManager.resolveCustomStops(initialTextCol, this.folderStyle.textGradientEnd, this.folderStyle.rainbowBrightness, isDarkTheme);
            initialBgGradient = `linear-gradient(${gradAngle}deg, ${stops.join(', ')})`;
        } else if (!initialTextCol && this.folderStyle.hex) {
            const settings = this.plugin.settings;
            const lightBrightness = (settings.lightModeBrightness || 0) / 100;
            const darkBrightness = (settings.darkModeBrightness || 0) / 100;
            const brightnessAmount = isDarkTheme ? darkBrightness : lightBrightness;
            
            const adjust = isDarkTheme
                ? Math.max(brightnessAmount, 0)
                : brightnessAmount === 0
                    ? -0.5
                    : brightnessAmount;
            
            const rgb = hexToRgbObj(this.folderStyle.hex);
            if (rgb) {
                const rgbStr = `${rgb.r}, ${rgb.g}, ${rgb.b}`;
                initialTextCol = isDarkTheme && adjust === 0
                    ? this.folderStyle.hex
                    : `rgb(${adjustBrightnessRgb(rgbStr, adjust)})`;
            }
        }

        const prevLabel = prev.createDiv({ text: this.item.name });
        if (initialBgGradient) {
            prevLabel.setCssStyles({
                backgroundImage: initialBgGradient,
                backgroundClip: "text",
                webkitTextFillColor: "transparent",
                color: "transparent",
                fontWeight: this.folderStyle.isBold ? "800" : "normal",
                fontStyle: this.folderStyle.isItalic ? "italic" : "normal",
                filter: isDarkTheme ? "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.75))" : "drop-shadow(0 1px 1px rgba(0, 0, 0, 0.15))",
                fontSize: "0.9em"
            });
        } else {
            prevLabel.setCssStyles({
                fontWeight: this.folderStyle.isBold ? "800" : "normal",
                fontStyle: this.folderStyle.isItalic ? "italic" : "normal",
                color: initialTextCol || "var(--text-normal)",
                fontSize: "0.9em"
            });
        }
        this._prevIconWrap = prevIconWrap;
        this._prevLabel = prevLabel;

        const body = contentEl.createDiv({ cls: "cf-tab-body" });
        body.setCssStyles({ padding: "16px 20px 8px", overflowY: "auto", maxHeight: "60vh" });

        const tabPanels: Record<string, HTMLElement> = {};
        const tabBtns: Record<string, HTMLElement> = {};

        tabs.forEach(t => {
            const btn = tabBar.createEl("button", { cls: "cf-tab-btn" });
            btn.setCssStyles({
                background: "transparent", border: "1px solid transparent", padding: "6px 14px",
                borderRadius: "20px", cursor: "pointer", fontSize: "0.85em",
                fontWeight: "600", display: "flex", alignItems: "center", gap: "6px",
                color: "var(--text-muted)", transition: "all 0.15s ease"
            });
            const btnIcon = btn.createSpan();
            obsidian.setIcon(btnIcon, t.icon);
            const biSvg = btnIcon.querySelector("svg") as unknown as HTMLElement | null;
            if (biSvg) biSvg.setCssStyles({ width: "14px", height: "14px" });
            btn.createSpan({ text: t.label });

            const panel = body.createDiv({ cls: "cf-tab-panel" });
            panel.setCssStyles({ display: "none" });
            tabPanels[t.id] = panel;
            tabBtns[t.id] = btn;

            btn.onclick = () => this._switchTab(t.id, tabBtns, tabPanels);
        });

        this._tabBtns = tabBtns;
        this._tabPanels = tabPanels;

        // ── APPEARANCE TAB ──────────────────────────────────────────────────
        const ap = tabPanels["appearance"];

        let lastPreviewIconId = "";
        const updatePreview = () => {
            if (!this._prevIconWrap || !this._prevLabel) return;
            try {
                const iconScale = this.plugin.settings.iconScale || 1.0;
                const previewIconW = Math.round(16 * iconScale);

                const effectiveIconColor = this.folderStyle.iconColor || this.folderStyle.hex || "#fff";
                
                const currentIconId = this.folderStyle.iconId || (this.isFolder ? "folder" : "file");
                if (currentIconId !== lastPreviewIconId) {
                    this._prevIconWrap.empty();
                    
                    const renderIconToTarget = (target: HTMLElement, sizePx: number) => {
                        if (this.plugin.iconManager.isEmojiIcon(currentIconId)) {
                            target.setText(currentIconId);
                            target.setCssStyles({ fontSize: `${Math.round(sizePx * 0.85)}px` });
                        } else {
                            const rawSvg = this.plugin.iconManager.getRawIconSvg(currentIconId);
                            if (rawSvg) {
                                // eslint-disable-next-line no-unsanitized/method -- Contextual fragment is safe here as svg content comes from curated internal asset maps or local files
                                const frag = activeDocument.createRange().createContextualFragment(rawSvg);
                                const svgEl = frag.querySelector("svg");
                                if (svgEl) {
                                    svgEl.removeAttribute("width");
                                    svgEl.removeAttribute("height");
                                    const isMeteo = currentIconId.startsWith('meteocons-') || currentIconId.startsWith('meteocons:') || currentIconId.startsWith('meteocons_');
                                    const isGenerative = currentIconId.startsWith('generative-') || currentIconId.startsWith('generative:') || currentIconId.startsWith('generative_');
                                    const isUseAnimations = currentIconId.startsWith('useanimations-') || currentIconId.startsWith('useanimations:') || currentIconId.startsWith('useanimations_') || currentIconId.startsWith('ua-');
                                    (svgEl as unknown as HTMLElement).setCssStyles({
                                        width: `${sizePx}px`, height: `${sizePx}px`,
                                        color: effectiveIconColor,
                                        ...(isMeteo ? { transform: "scale(1.45)", transformOrigin: "center center" } : (isGenerative ? { transform: "scale(1.2)", transformOrigin: "center center" } : (isUseAnimations ? { transform: "scale(1.15)", transformOrigin: "center center" } : {})))
                                    });
                                    target.appendChild(svgEl);
                                }
                            } else {
                                obsidian.setIcon(target, currentIconId);
                                const svgEl = target.querySelector("svg") as unknown as HTMLElement | null;
                                if (svgEl) svgEl.setCssStyles({ width: `${sizePx}px`, height: `${sizePx}px`, color: effectiveIconColor });
                            }
                        }
                    };

                    renderIconToTarget(this._prevIconWrap, previewIconW);
                    lastPreviewIconId = currentIconId;
                }

                this._prevIconWrap.setCssStyles({ backgroundColor: "transparent" });
                const prevSvg = this._prevIconWrap.querySelector("svg") as unknown as HTMLElement | null;
                if (prevSvg) {
                    const isMeteo = currentIconId.startsWith('meteocons-') || currentIconId.startsWith('meteocons:') || currentIconId.startsWith('meteocons_');
                    const isGenerative = currentIconId.startsWith('generative-') || currentIconId.startsWith('generative:') || currentIconId.startsWith('generative_');
                    const isUseAnimations = currentIconId.startsWith('useanimations-') || currentIconId.startsWith('useanimations:') || currentIconId.startsWith('useanimations_') || currentIconId.startsWith('ua-');
                    prevSvg.setCssStyles({
                        color: effectiveIconColor,
                        width: `${previewIconW}px`,
                        height: `${previewIconW}px`,
                        ...(isMeteo ? { transform: "scale(1.45)", transformOrigin: "center center" } : (isGenerative ? { transform: "scale(1.2)", transformOrigin: "center center" } : (isUseAnimations ? { transform: "scale(1.15)", transformOrigin: "center center" } : {})))
                    });
                }
                
                // Update preview bar background and border
                if (this._prevBar) {
                    if (this.folderStyle.hex) {
                        const rgb = hexToRgbObj(this.folderStyle.hex);
                        if (rgb) {
                            const isDark = isDarkMode();
                            const depth = Math.max(0, normalizeVaultPath(this.item.path).split('/').length - 1);
                            
                            const opacity = ColorResolver.resolveOpacity(
                                !this.isFolder,
                                depth,
                                this.folderStyle,
                                null,
                                this.plugin.settings.fileBackgroundOpacity,
                                this.plugin.settings.rootOpacity,
                                this.plugin.settings.subfolderOpacity,
                                this.plugin.settings.rootStyle,
                                this.plugin.settings.autoColorFiles,
                                !!(this.plugin.settings.notebookNavigatorSupport && this.plugin.settings.notebookNavigatorFileBackground),
                                isDark
                            );
                            
                            const br = this.folderStyle.borderRadius !== undefined ? this.folderStyle.borderRadius : (this.plugin.settings.folderBorderRadius ?? 6);
                            this._prevBar.setCssStyles({
                                backgroundColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`,
                                border: `1px solid rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.25)`,
                                borderRadius: `${br}px`
                            });
                        } else {
                            const br = this.folderStyle.borderRadius !== undefined ? this.folderStyle.borderRadius : (this.plugin.settings.folderBorderRadius ?? 6);
                            this._prevBar.setCssStyles({
                                backgroundColor: "var(--background-secondary)",
                                border: "1px solid var(--background-modifier-border)",
                                borderRadius: `${br}px`
                            });
                        }
                    } else {
                        const br = this.folderStyle.borderRadius !== undefined ? this.folderStyle.borderRadius : (this.plugin.settings.folderBorderRadius ?? 6);
                        this._prevBar.setCssStyles({
                            backgroundColor: "var(--background-secondary)",
                            border: "1px solid var(--background-modifier-border)",
                            borderRadius: `${br}px`
                        });
                    }
                }

                let textCol = this.folderStyle.textColor;
                let bgGradient = "";
                
                if (this.folderStyle.textGradient && textCol && this.folderStyle.textGradientEnd) {
                    const stops = RainbowManager.resolveCustomStops(textCol, this.folderStyle.textGradientEnd, this.folderStyle.rainbowBrightness, isDarkMode());
                    const angle = this.plugin.settings.rainbowGradientAngle ?? 90;
                    bgGradient = `linear-gradient(${angle}deg, ${stops.join(', ')})`;
                } else if (this.folderStyle.hex) {
                    const isDark = isDarkMode();
                    const settings = this.plugin.settings;
                    const lightBrightness = (settings.lightModeBrightness || 0) / 100;
                    const darkBrightness = (settings.darkModeBrightness || 0) / 100;
                    const brightnessAmount = isDark ? darkBrightness : lightBrightness;
                    
                    const rgb = hexToRgbObj(this.folderStyle.hex);
                    const rgbStr = rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : "128, 128, 128";
                    
                    const depth = Math.max(0, normalizeVaultPath(this.item.path).split('/').length - 1);
                    
                    textCol = ColorResolver.resolveTextColor(
                        !this.isFolder,
                        depth,
                        this.folderStyle.hex,
                        rgbStr,
                        this.folderStyle,
                        null,
                        isDark,
                        brightnessAmount,
                        this.plugin.settings.rootStyle,
                        this.plugin.settings.outlineOnly,
                        true
                    );
                }

                if (bgGradient) {
                    this._prevLabel.setCssStyles({
                        backgroundImage: bgGradient,
                        backgroundClip: "text",
                        webkitTextFillColor: "transparent",
                        color: "transparent",
                        fontWeight: this.folderStyle.isBold ? "800" : "normal",
                        fontStyle: this.folderStyle.isItalic ? "italic" : "normal",
                        filter: isDarkMode() ? "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.75))" : "drop-shadow(0 1px 1px rgba(0, 0, 0, 0.15))"
                    });
                } else {
                    this._prevLabel.setCssStyles({
                        backgroundImage: "none",
                        backgroundClip: "initial",
                        webkitTextFillColor: "initial",
                        color: textCol || "var(--text-normal)",
                        fontWeight: this.folderStyle.isBold ? "800" : "normal",
                        fontStyle: this.folderStyle.isItalic ? "italic" : "normal"
                    });
                }

                // Hardening: Update the big icon box in the Icon tab if it's active
                if (this._curIconBox) {
                    this._refreshIconSelection(this.folderStyle.iconId, this._curIconBox);
                }
            } catch (e) {
                console.warn("Colorful Folders: Preview update failed", e as Error);
            }
        };
        this._updatePreview = updatePreview;

        // ── SECTION: Background Color ──
        const bgSection = ap.createDiv({ cls: 'cf-picker-section' });
        const isBgFocus = this.focusSection === 'background';
        bgSection.setCssStyles({
            padding: "10px", borderRadius: "8px", 
            border: isBgFocus ? "1px solid var(--interactive-accent)" : "1px solid var(--background-modifier-border)",
            backgroundColor: isBgFocus ? "rgba(var(--interactive-accent-rgb), 0.05)" : "rgba(var(--mono-rgb-100), 0.03)", 
            marginBottom: "12px",
            transition: "all 0.5s ease"
        });
        if (isBgFocus) bgSection.setCssStyles({ boxShadow: "0 0 15px rgba(var(--interactive-accent-rgb), 0.15)" });

        const bgHeader = bgSection.createDiv();
        bgHeader.setCssStyles({ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" });
        const bgLabel = bgHeader.createDiv();
        bgLabel.setCssStyles({ fontSize: "0.85em", fontWeight: "700", color: "var(--text-normal)", opacity: "0.9" });
        bgLabel.textContent = t("modal.color_picker.bg_styling");

        const applyBgBtn = bgHeader.createEl("button", { text: t("modal.color_picker.apply_bg") });
        applyBgBtn.setCssStyles({
            padding: "2px 8px", borderRadius: "4px", fontSize: "0.7em", fontWeight: "600",
            cursor: "pointer", border: "1px solid var(--interactive-accent)",
            background: "var(--interactive-accent)", color: "var(--text-on-accent)"
        });
        applyBgBtn.onclick = async () => {
            const path = this.item.path;
            const existing = (StyleResolver.getStyle(this.plugin, path) || {});
            const finalStyle: FolderStyle = { ...existing };
            if (this.modifiedFields.has('hex')) {
                if (this.folderStyle.hex) finalStyle.hex = this.folderStyle.hex;
                else delete finalStyle.hex;
            }
            if (this.modifiedFields.has('opacity')) {
                if (this.folderStyle.opacity !== undefined) finalStyle.opacity = this.folderStyle.opacity;
                else delete finalStyle.opacity;
            }
            if (this.modifiedFields.has('applyToSubfolders')) {
                finalStyle.applyToSubfolders = this.folderStyle.applyToSubfolders;
            }
            if (this.modifiedFields.has('applyToFiles')) {
                finalStyle.applyToFiles = this.folderStyle.applyToFiles;
            }
            if (this.modifiedFields.has('borderRadius')) {
                if (this.folderStyle.borderRadius !== undefined) finalStyle.borderRadius = this.folderStyle.borderRadius;
                else delete finalStyle.borderRadius;
            }
            if (Object.keys(finalStyle).length === 0) {
                delete this.plugin.settings.customFolderColors[path];
            } else {
                this.plugin.settings.customFolderColors[path] = finalStyle;
            }
            await this.plugin.saveSettings();
            void this.plugin.generateStyles();
            this.close();
        };

        const bgPickerContainer = bgSection.createDiv();
        createVisualColorPicker(bgPickerContainer, this.folderStyle.hex, (hex) => {
            this.folderStyle.hex = hex;
            this.modifiedFields.add('hex');
            updatePreview();
        }, { showAlpha: false });

        // ── Standalone Opacity Slider (fully independent from color) ──
        const opRow = bgSection.createDiv();
        opRow.setCssStyles({
            display: 'flex', alignItems: 'center', gap: '10px',
            marginTop: '10px', padding: '8px 4px'
        });
        const opLabel = opRow.createSpan({ text: t("modal.color_picker.background_opacity") });
        opLabel.setCssStyles({ fontSize: '0.78em', fontWeight: '700', color: 'var(--text-muted)', whiteSpace: 'nowrap' });

        const opSlider = opRow.createEl('input', { type: 'range' });
        opSlider.min = '0'; opSlider.max = '100';
        const isDark = isDarkMode();
        const isAutoFileOn = this.plugin.settings.outlineOnly ? false : this.plugin.settings.autoColorFiles;
        const defaultOp = this.isFolder 
            ? (this.plugin.settings.rootOpacity ?? 0.5) 
            : (isAutoFileOn ? (this.plugin.settings.fileBackgroundOpacity ?? (isDark ? 0.1 : 0.15)) : 0.0);
        opSlider.value = String(Math.round((this.folderStyle.opacity ?? defaultOp) * 100));
        opSlider.setCssStyles({ flex: '1', cursor: 'pointer' });

        const opValLabel = opRow.createSpan();
        opValLabel.setCssStyles({ fontSize: '0.78em', fontWeight: '700', color: 'var(--text-normal)', minWidth: '34px', textAlign: 'right' });
        opValLabel.textContent = `${opSlider.value}%`;

        opSlider.addEventListener('input', () => {
            this.folderStyle.opacity = parseInt(opSlider.value) / 100;
            this.modifiedFields.add('opacity');
            opValLabel.textContent = `${opSlider.value}%`;
            updatePreview();
        });

        // ── Custom Border Radius Slider ──
        const brRow = bgSection.createDiv();
        brRow.setCssStyles({
            display: 'flex', alignItems: 'center', gap: '10px',
            marginTop: '10px', padding: '8px 4px'
        });

        const brLabel = brRow.createSpan({ text: t("modal.color_picker.border_radius") });
        brLabel.setCssStyles({ fontSize: '0.78em', fontWeight: '700', color: 'var(--text-muted)', whiteSpace: 'nowrap' });

        const brSlider = brRow.createEl('input', { type: 'range' });
        brSlider.min = '0'; brSlider.max = '50';
        const defaultBr = this.plugin.settings.folderBorderRadius ?? 6;
        brSlider.value = String(this.folderStyle.borderRadius ?? defaultBr);
        brSlider.setCssStyles({ flex: '1', cursor: 'pointer' });

        const brValLabel = brRow.createSpan();
        brValLabel.setCssStyles({ fontSize: '0.78em', fontWeight: '700', color: 'var(--text-normal)', minWidth: '34px', textAlign: 'right' });
        brValLabel.textContent = `${brSlider.value}px`;

        brSlider.addEventListener('input', () => {
            this.folderStyle.borderRadius = parseInt(brSlider.value);
            this.modifiedFields.add('borderRadius');
            brValLabel.textContent = `${brSlider.value}px`;
            updatePreview();
        });

        // ── SECTION: Text Color ──
        const txtSection = ap.createDiv({ cls: 'cf-picker-section' });
        const isColorFocus = this.focusSection === 'color';
        txtSection.setCssStyles({
            padding: "10px", borderRadius: "8px", 
            border: isColorFocus ? "1px solid var(--interactive-accent)" : "1px solid var(--background-modifier-border)",
            backgroundColor: isColorFocus ? "rgba(var(--interactive-accent-rgb), 0.05)" : "rgba(var(--mono-rgb-100), 0.03)", 
            marginBottom: "12px",
            transition: "all 0.5s ease"
        });
        if (isColorFocus) txtSection.setCssStyles({ boxShadow: "0 0 15px rgba(var(--interactive-accent-rgb), 0.15)" });

        const txtHeader = txtSection.createDiv();
        txtHeader.setCssStyles({ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" });
        const txtLabel = txtHeader.createDiv();
        txtLabel.setCssStyles({ fontSize: "0.85em", fontWeight: "700", color: "var(--text-normal)", opacity: "0.9" });
        txtLabel.textContent = t("modal.color_picker.text_styling");

        const txtActionsRow = txtHeader.createDiv();
        txtActionsRow.setCssStyles({ display: "flex", gap: "6px" });

        const resetTxtBtn = txtActionsRow.createEl("button", { text: t("modal.color_picker.reset_txt") });
        resetTxtBtn.setCssStyles({ padding: "2px 6px", borderRadius: "4px", fontSize: "0.7em", border: "1px solid var(--background-modifier-border)", background: "none", color: "var(--text-muted)", cursor: "pointer" });
        
        const applyTxtBtn = txtActionsRow.createEl("button", { text: t("modal.color_picker.apply_txt") });
        applyTxtBtn.setCssStyles({
            padding: "2px 8px", borderRadius: "4px", fontSize: "0.7em", fontWeight: "600",
            cursor: "pointer", border: "1px solid var(--interactive-accent)",
            background: "var(--interactive-accent)", color: "var(--text-on-accent)"
        });
        applyTxtBtn.onclick = async () => {
            const path = this.item.path;
            const existing = (StyleResolver.getStyle(this.plugin, path) || {});
            const finalStyle: FolderStyle = { ...existing };
            if (this.modifiedFields.has('textColor')) {
                if (this.folderStyle.textColor) finalStyle.textColor = this.folderStyle.textColor;
                else delete finalStyle.textColor;
            }
            if (this.modifiedFields.has('textGradient')) {
                finalStyle.textGradient = this.folderStyle.textGradient;
            }
            if (this.modifiedFields.has('textGradientEnd')) {
                if (this.folderStyle.textGradientEnd) finalStyle.textGradientEnd = this.folderStyle.textGradientEnd;
                else delete finalStyle.textGradientEnd;
            }
            if (this.modifiedFields.has('rainbowBrightness')) {
                if (this.folderStyle.rainbowBrightness !== undefined) finalStyle.rainbowBrightness = this.folderStyle.rainbowBrightness;
                else delete finalStyle.rainbowBrightness;
            }
            if (this.modifiedFields.has('isBold')) {
                finalStyle.isBold = this.folderStyle.isBold;
            }
            if (this.modifiedFields.has('isItalic')) {
                finalStyle.isItalic = this.folderStyle.isItalic;
            }
            if (this.modifiedFields.has('applyToSubfolders')) {
                finalStyle.applyToSubfolders = this.folderStyle.applyToSubfolders;
            }
            if (this.modifiedFields.has('applyToFiles')) {
                finalStyle.applyToFiles = this.folderStyle.applyToFiles;
            }
            if (Object.keys(finalStyle).length === 0) {
                delete this.plugin.settings.customFolderColors[path];
            } else {
                this.plugin.settings.customFolderColors[path] = finalStyle;
            }
            await this.plugin.saveSettings();
            void this.plugin.generateStyles();
            this.close();
        };

        const textPickerLabel = txtSection.createDiv({ text: this.folderStyle.textGradient ? t("modal.color_picker.start_color") : t("modal.color_picker.text_color") });
        textPickerLabel.setCssStyles({ fontSize: "0.78em", fontWeight: "700", color: "var(--text-muted)", marginBottom: "4px" });

        const textPickerContainer = txtSection.createDiv();
        const textPicker = createVisualColorPicker(textPickerContainer, this.folderStyle.textColor || '#ffffff', (hex) => {
            this.folderStyle.textColor = hex;
            this.modifiedFields.add('textColor');
            updatePreview();
        }, { showAlpha: false });
        let brightSlider: HTMLInputElement | null = null;
        let brightValLabel: HTMLSpanElement | null = null;
        const isRootFolder = this.isFolder && (!this.item.path.includes("/") || this.item.path === "/");

        let boldToggle: obsidian.ToggleComponent | null = null;
        let italicToggle: obsidian.ToggleComponent | null = null;
        let gradToggle: obsidian.ToggleComponent | null = null;

        // End color picker row
        const gradEndSection = txtSection.createDiv();
        gradEndSection.setCssStyles({
            marginTop: "12px",
            display: this.folderStyle.textGradient ? "block" : "none"
        });
        const gradEndLabel = gradEndSection.createDiv({ text: t("modal.color_picker.end_color") });
        gradEndLabel.setCssStyles({
            fontSize: "0.78em", fontWeight: "700", color: "var(--text-muted)", marginBottom: "4px"
        });
        const gradEndPickerWrap = gradEndSection.createDiv();
        const gradEndPicker = createVisualColorPicker(gradEndPickerWrap, this.folderStyle.textGradientEnd || '#00ffff', (hex) => {
            this.folderStyle.textGradientEnd = hex;
            this.modifiedFields.add('textGradientEnd');
            updatePreview();
        }, { showAlpha: false });

        if (isRootFolder) {
            const brightRow = gradEndSection.createDiv();
            brightRow.setCssStyles({
                display: 'flex', alignItems: 'center', gap: '10px', marginTop: '12px'
            });
            const brightLabel = brightRow.createSpan({ text: t("modal.color_picker.brightness") });
            brightLabel.setCssStyles({ fontSize: '0.78em', fontWeight: '700', color: 'var(--text-muted)', whiteSpace: 'nowrap' });

            brightSlider = brightRow.createEl('input', { type: 'range' });
            brightSlider.min = '1'; brightSlider.max = '100';
            brightSlider.value = String(this.folderStyle.rainbowBrightness !== undefined ? this.folderStyle.rainbowBrightness : 50);
            brightSlider.setCssStyles({ flex: '1', cursor: 'pointer' });

            brightValLabel = brightRow.createSpan();
            brightValLabel.setCssStyles({ fontSize: '0.78em', fontWeight: '700', color: 'var(--text-normal)', minWidth: '34px', textAlign: 'right' });
            brightValLabel.textContent = `${brightSlider.value}`;

            brightSlider.addEventListener('input', () => {
                const val = parseInt(brightSlider.value);
                this.folderStyle.rainbowBrightness = val;
                this.modifiedFields.add('rainbowBrightness');
                brightValLabel.textContent = `${val}`;
                updatePreview();
            });
        }

        resetTxtBtn.onclick = () => {
            this.folderStyle.textColor = '';
            this.modifiedFields.add('textColor');
            this.folderStyle.textGradient = false;
            this.modifiedFields.add('textGradient');
            this.folderStyle.textGradientEnd = '';
            this.modifiedFields.add('textGradientEnd');
            this.folderStyle.rainbowBrightness = 50;
            this.modifiedFields.add('rainbowBrightness');
            
            if (gradToggle !== null) gradToggle.setValue(false);
            if (boldToggle !== null) boldToggle.setValue(false);
            if (italicToggle !== null) italicToggle.setValue(false);

            gradEndSection.setCssStyles({ display: "none" });
            textPickerLabel.setText("Text color");
            textPicker.setHex('#ffffff');
            gradEndPicker.setHex('#00ffff');
            if (brightSlider && brightValLabel) {
                brightSlider.value = '50';
                brightValLabel.textContent = '50';
            }
            updatePreview();
        };

        // Typography settings section using native Obsidian Settings (Toggle Switch components)
        const typoContainer = txtSection.createDiv();
        typoContainer.setCssStyles({ marginTop: "12px", borderTop: "1px solid var(--background-modifier-border)", paddingTop: "8px" });

        new obsidian.Setting(typoContainer)
            .setName(t("modal.color_picker.bold_text"))
            .addToggle(toggle => {
                boldToggle = toggle;
                toggle.setValue(!!this.folderStyle.isBold)
                    .onChange(value => {
                        this.folderStyle.isBold = value;
                        this.modifiedFields.add('isBold');
                        updatePreview();
                    });
            });

        new obsidian.Setting(typoContainer)
            .setName(t("modal.color_picker.italic_text"))
            .addToggle(toggle => {
                italicToggle = toggle;
                toggle.setValue(!!this.folderStyle.isItalic)
                    .onChange(value => {
                        this.folderStyle.isItalic = value;
                        this.modifiedFields.add('isItalic');
                        updatePreview();
                    });
            });

        new obsidian.Setting(typoContainer)
            .setName(t("modal.color_picker.custom_rainbow"))
            .addToggle(toggle => {
                gradToggle = toggle;
                toggle.setValue(!!this.folderStyle.textGradient)
                    .onChange(value => {
                        this.folderStyle.textGradient = value;
                        this.modifiedFields.add('textGradient');
                        gradEndSection.setCssStyles({ display: value ? "block" : "none" });
                        textPickerLabel.setText(value ? "Start Color" : "Text Color");
                        if (value) {
                            if (!this.folderStyle.textColor) {
                                this.folderStyle.textColor = '#ffffff';
                                this.modifiedFields.add('textColor');
                                textPicker.setHex('#ffffff');
                            }
                            if (!this.folderStyle.textGradientEnd) {
                                this.folderStyle.textGradientEnd = '#00ffff';
                                this.modifiedFields.add('textGradientEnd');
                                gradEndPicker.setHex('#00ffff');
                            }
                        }
                        updatePreview();
                    });
            });

        // Quick Apply Buttons for Appearance
        // Icon selection tab info...


        // ── ICON TAB ────────────────────────────────────────────────────────
        const ic = tabPanels["icon"];

        // Current icon display
        // ── SECTION: Icon Color ──
        const icColorSection = ic.createDiv();
        icColorSection.setCssStyles({
            padding: "10px", borderRadius: "8px", border: "1px solid var(--background-modifier-border)",
            backgroundColor: "rgba(var(--mono-rgb-100), 0.03)", marginBottom: "12px"
        });

        const icColorHeader = icColorSection.createDiv();
        icColorHeader.setCssStyles({ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" });
        const icColorLabel = icColorHeader.createDiv();
        icColorLabel.setCssStyles({ fontSize: "0.85em", fontWeight: "700", color: "var(--text-normal)", opacity: "0.9" });
        icColorLabel.textContent = 'Icon styling';

        const icColorActions = icColorHeader.createDiv();
        icColorActions.setCssStyles({ display: "flex", gap: "6px" });
        const resetIcBtn = icColorActions.createEl("button", { text: t("modal.color_picker.icon_color_reset") });
        resetIcBtn.setCssStyles({ padding: "2px 6px", borderRadius: "4px", fontSize: "0.7em", border: "1px solid var(--background-modifier-border)", background: "none", color: "var(--text-muted)", cursor: "pointer" });
        
        const applyIcBtn = icColorActions.createEl("button", { text: t("modal.color_picker.icon_color_apply") });
        applyIcBtn.setCssStyles({
            padding: "2px 8px", borderRadius: "4px", fontSize: "0.7em", fontWeight: "600",
            cursor: "pointer", border: "1px solid var(--interactive-accent)",
            background: "var(--interactive-accent)", color: "var(--text-on-accent)"
        });
        applyIcBtn.onclick = async () => {
            const path = this.item.path;
            const existing = (StyleResolver.getStyle(this.plugin, path) || {});
            const finalStyle: FolderStyle = { ...existing };
            if (this.modifiedFields.has('iconId')) {
                if (this.folderStyle.iconId) finalStyle.iconId = this.folderStyle.iconId;
                else delete finalStyle.iconId;
            }
            if (this.modifiedFields.has('expandedIconId')) {
                if (this.folderStyle.expandedIconId) finalStyle.expandedIconId = this.folderStyle.expandedIconId;
                else delete finalStyle.expandedIconId;
            }
            if (this.modifiedFields.has('activeIconId')) {
                if (this.folderStyle.activeIconId) finalStyle.activeIconId = this.folderStyle.activeIconId;
                else delete finalStyle.activeIconId;
            }
            if (this.modifiedFields.has('iconColor')) {
                if (this.folderStyle.iconColor) finalStyle.iconColor = this.folderStyle.iconColor;
                else delete finalStyle.iconColor;
            }
            if (this.modifiedFields.has('applyToSubfolders')) {
                finalStyle.applyToSubfolders = this.folderStyle.applyToSubfolders;
            }
            if (this.modifiedFields.has('applyToFiles')) {
                finalStyle.applyToFiles = this.folderStyle.applyToFiles;
            }
            if (Object.keys(finalStyle).length === 0) {
                delete this.plugin.settings.customFolderColors[path];
            } else {
                this.plugin.settings.customFolderColors[path] = finalStyle;
            }
            await this.plugin.saveSettings();
            void this.plugin.generateStyles();
            this.close();
        };

        const icColorPickerContainer = icColorSection.createDiv();
        const icColorPicker = createVisualColorPicker(icColorPickerContainer, this.folderStyle.iconColor || this.folderStyle.hex || '#eb6f92', (hex) => {
            this.folderStyle.iconColor = hex;
            this.modifiedFields.add('iconColor');
            updatePreview();
        }, { showAlpha: false });
        resetIcBtn.onclick = () => {
            this.folderStyle.iconColor = '';
            this.modifiedFields.add('iconColor');
            icColorPicker.setHex(this.folderStyle.hex || '#eb6f92');
            updatePreview();
        };



        // Search & Filter Row
        let targetIconField: 'iconId' | 'expandedIconId' | 'activeIconId' = 'iconId';
        
        const stateSelector = ic.createDiv();
        stateSelector.setCssStyles({
            display: "flex", gap: "10px", marginBottom: "12px", background: "var(--background-secondary)",
            padding: "4px", borderRadius: "8px", border: "1px solid var(--background-modifier-border)"
        });

        const makeBtn = (label: string) => {
            const btn = stateSelector.createEl("button", { text: label });
            btn.setCssStyles({
                flex: "1", padding: "6px 0", background: "transparent", border: "none",
                borderRadius: "6px", cursor: "pointer", fontSize: "0.85em",
                color: "var(--text-muted)", transition: "all 0.15s ease"
            });
            return btn;
        };

        if (this.isFolder) {
            const collapsedBtn = makeBtn("Collapsed Icon");
            const expandedBtn = makeBtn("Expanded Icon");
            
            const updateStateBtns = () => {
                collapsedBtn.setCssStyles({
                    background: targetIconField === 'iconId' ? "var(--background-modifier-active)" : "transparent",
                    color: targetIconField === 'iconId' ? "var(--text-normal)" : "var(--text-muted)",
                    fontWeight: targetIconField === 'iconId' ? "600" : "normal"
                });
                expandedBtn.setCssStyles({
                    background: targetIconField === 'expandedIconId' ? "var(--background-modifier-active)" : "transparent",
                    color: targetIconField === 'expandedIconId' ? "var(--text-normal)" : "var(--text-muted)",
                    fontWeight: targetIconField === 'expandedIconId' ? "600" : "normal"
                });
            };
            
            collapsedBtn.onclick = () => {
                targetIconField = 'iconId';
                updateStateBtns();
                renderIcons(searchInput.value, filterSelect.value);
            };
            
            expandedBtn.onclick = () => {
                targetIconField = 'expandedIconId';
                updateStateBtns();
                renderIcons(searchInput.value, filterSelect.value);
            };
            
            updateStateBtns();
        } else {
            const defaultBtn = makeBtn("Default Icon");
            const activeBtn = makeBtn("Active / Open Icon");

            const updateFileStateBtns = () => {
                defaultBtn.setCssStyles({
                    background: targetIconField === 'iconId' ? "var(--background-modifier-active)" : "transparent",
                    color: targetIconField === 'iconId' ? "var(--text-normal)" : "var(--text-muted)",
                    fontWeight: targetIconField === 'iconId' ? "600" : "normal"
                });
                activeBtn.setCssStyles({
                    background: targetIconField === 'activeIconId' ? "var(--background-modifier-active)" : "transparent",
                    color: targetIconField === 'activeIconId' ? "var(--text-normal)" : "var(--text-muted)",
                    fontWeight: targetIconField === 'activeIconId' ? "600" : "normal"
                });
            };

            defaultBtn.onclick = () => {
                targetIconField = 'iconId';
                updateFileStateBtns();
                renderIcons(searchInput.value, filterSelect.value);
            };

            activeBtn.onclick = () => {
                targetIconField = 'activeIconId';
                updateFileStateBtns();
                renderIcons(searchInput.value, filterSelect.value);
            };

            updateFileStateBtns();
        }

        const searchRow = ic.createDiv();
        searchRow.setCssStyles({ display: "flex", gap: "8px", marginBottom: "12px", alignItems: "center" });
        
        const searchInputWrap = searchRow.createDiv();
        searchInputWrap.setCssStyles({ position: "relative", flex: "1" });
        
        const searchInput = searchInputWrap.createEl("input", { type: "text" });
        searchInput.setCssStyles({
            width: "100%", padding: "7px 12px 7px 34px", borderRadius: "7px",
            border: "1px solid var(--background-modifier-border)",
            backgroundColor: "var(--background-secondary)", color: "var(--text-normal)",
            fontSize: "0.85em", boxSizing: "border-box"
        });
        searchInput.placeholder = t("modal.color_picker.search_placeholder");
        
        const searchIcon = searchInputWrap.createDiv();
        searchIcon.setCssStyles({
            position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)",
            pointerEvents: "none", color: "var(--text-muted)"
        });
        obsidian.setIcon(searchIcon, "search");
        const ssvg = searchIcon.querySelector("svg") as unknown as HTMLElement | null;
        if (ssvg) ssvg.setCssStyles({ width: "14px", height: "14px" });

        const customMap = this.plugin.getCustomIconsMap();
        const customIds = Object.keys(customMap);
        const localIds = this.plugin.localFileSystemIcons ? Object.keys(this.plugin.localFileSystemIcons) : [];
        const combinedCustomIds = Array.from(new Set([...customIds, ...localIds]));
        const prefixes = new Set(['all', 'lucide']);

        const hasAnimated = combinedCustomIds.some(id => this.plugin.animatedIconService?.isAnimatedIcon(id));
        if (hasAnimated) {
            prefixes.add('animated');
        }

        combinedCustomIds.forEach(id => {
            prefixes.add(IconPackIndex.getPackPrefix(id));
        });

        const filterSelect = searchRow.createEl("select");
        filterSelect.setCssStyles({
            padding: "6px 10px", borderRadius: "6px", border: "1px solid var(--background-modifier-border)",
            backgroundColor: "var(--background-secondary)", color: "var(--text-normal)", fontSize: "0.85em"
        });

        const packDisplayNames: Record<string, string> = {
            'all': t("settings.option.all_packs"),
            'animated': '✨ ANIMATED ICONS',
            'lucide': 'LUCIDE',
            'line-md': 'LINE-MD (ANIMATED)',
            'meteocons': 'METEOCONS (ANIMATED)',
            'generative': 'GENERATIVE UI (ANIMATED)',
            'simple-icons': 'SIMPLE ICONS',
            'tabler': 'TABLER',
            'bi': 'BOOTSTRAP',
            'feather': 'FEATHER',
            'remix': 'REMIX',
            'bx': 'BOXICONS',
            'octicon': 'OCTICONS',
            'ra': 'RPG AWESOME',
            'fa-solid': 'FONT AWESOME SOLID',
            'fa-regular': 'FONT AWESOME REGULAR',
            'custom': 'CUSTOM'
        };

        Array.from(prefixes).sort().forEach(p => {
            const opt = filterSelect.createEl("option", { text: packDisplayNames[p] || p.toUpperCase(), value: p });
            if (p === 'all') opt.selected = true;
        });


        const recentWrap = ic.createDiv();

        // The main grid is windowed; recently used icons stay in a separate,
        // small (at most 12) static region above it.
        const iconGrid = ic.createDiv({ cls: "cf-icon-grid" });
        iconGrid.setCssStyles({
            maxHeight: "280px", overflowY: "auto",
            border: "1px solid var(--background-modifier-border)",
            borderRadius: "8px", padding: "8px"
        });

        // Merge custom icons into the list
        const lucideRaw = obsidian.getIconIds ? obsidian.getIconIds() : [];
        const lucideIcons = Array.from(new Set(
            lucideRaw.map(id => id.replace(/^lucide-/, ''))
        )).filter(id => id.length > 0 && !id.includes(':'));
        const allIcons = Array.from(new Set([...combinedCustomIds, ...lucideIcons]));
        const lowerNames = new Map(allIcons.map(id => [id, id.toLowerCase()]));
        const packByIcon = new Map(combinedCustomIds.map(id => [id, IconPackIndex.getPackPrefix(id)]));
        const iconScale = this.plugin.settings.iconScale || 1.0;
        const gridIconW = Math.round(24 * iconScale);
        const cellSize = Math.round(44 * (iconScale > 1.0 ? iconScale : 1.0));
        const svgTemplateCache = new LRUCache<string, Element>(256);

        const isValidIconId = (iconId: string): boolean => {
            if (!iconId) return false;
            if (this.plugin.iconManager.isEmojiIcon(iconId)) return true;
            if (this.plugin.iconManager.getRawIconSvg(iconId)) return true;
            if (obsidian.getIcon && (obsidian.getIcon(iconId) || obsidian.getIcon(`lucide-${iconId}`))) return true;
            return false;
        };

        if (this.plugin.settings.recentlyUsedIcons && this.plugin.settings.recentlyUsedIcons.length > 0) {
            this.plugin.settings.recentlyUsedIcons = this.plugin.settings.recentlyUsedIcons.filter(id => isValidIconId(id));
        }

        const getSvgTemplate = (id: string, rawSvg: string): Element | null => {
            const cached = svgTemplateCache.get(id);
            if (cached) return cached;
            const cleanSvg = rawSvg.includes('\\"') ? rawSvg.replace(/\\"/g, '"') : rawSvg;
            // eslint-disable-next-line no-unsanitized/method -- Contextual fragment is safe here as svg content comes from curated internal asset maps or local files
            const frag = activeDocument.createRange().createContextualFragment(cleanSvg);
            const svgEl = frag.querySelector("svg");
            if (!svgEl) return null;
            svgEl.removeAttribute("width");
            svgEl.removeAttribute("height");
            svgTemplateCache.set(id, svgEl);
            return svgEl;
        };

        const renderIconCell = (id: string, cell: HTMLElement) => {
            if (!isValidIconId(id)) return;
            cell.addClass("cf-icon-cell");
            const isSelectedCell = this.folderStyle[targetIconField] === id;
            cell.setCssStyles({
                width: `${cellSize}px`, height: `${cellSize}px`, borderRadius: "7px",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", transition: "background-color 0.12s ease",
                backgroundColor: isSelectedCell ? "var(--interactive-accent)" : "transparent",
                border: "2px solid " + (isSelectedCell ? "var(--interactive-accent)" : "transparent")
            });

            if (this.plugin.iconManager.isEmojiIcon(id)) {
                cell.setText(id);
                cell.setCssStyles({ fontSize: `${Math.round(gridIconW * 0.85)}px` });
            } else {
                const rawSvg = this.plugin.iconManager.getRawIconSvg(id);
                if (rawSvg) {
                    const templateSvg = getSvgTemplate(id, rawSvg);
                    if (templateSvg) {
                        const svgEl = templateSvg.cloneNode(true) as HTMLElement;
                        const isMeteo = id.startsWith('meteocons-') || id.startsWith('meteocons:') || id.startsWith('meteocons_');
                        const isGenerative = id.startsWith('generative-') || id.startsWith('generative:') || id.startsWith('generative_');
                        const isUseAnimations = id.startsWith('useanimations-') || id.startsWith('useanimations:') || id.startsWith('useanimations_') || id.startsWith('ua-');
                        svgEl.setCssStyles({
                            width: `${gridIconW}px`, height: `${gridIconW}px`,
                            color: isSelectedCell ? "#fff" : "var(--text-normal)",
                            ...(isMeteo ? { transform: "scale(1.45)", transformOrigin: "center center" } : (isGenerative ? { transform: "scale(1.2)", transformOrigin: "center center" } : (isUseAnimations ? { transform: "scale(1.15)", transformOrigin: "center center" } : {})))
                        });
                        cell.appendChild(svgEl);
                    }
                } else {
                    obsidian.setIcon(cell, id);
                    const cellSvg = cell.querySelector("svg") as unknown as HTMLElement | null;
                    if (cellSvg) {
                        cellSvg.removeAttribute('width');
                        cellSvg.removeAttribute('height');
                        cellSvg.setCssStyles({ width: `${gridIconW}px`, height: `${gridIconW}px`, color: isSelectedCell ? "#fff" : "var(--text-normal)" });
                    }
                }
            }

            cell.title = id;
            cell.onmouseenter = () => {
                if (this.folderStyle[targetIconField] !== id) cell.setCssStyles({ backgroundColor: "var(--background-modifier-hover)" });
            };
            cell.onmouseleave = () => {
                if (this.folderStyle[targetIconField] !== id) cell.setCssStyles({ backgroundColor: "transparent" });
            };
            cell.onclick = () => {
                if (this.folderStyle[targetIconField] === id) {
                    this.folderStyle[targetIconField] = "";
                } else {
                    this.folderStyle[targetIconField] = id;
                    void this._addToRecentlyUsed(id);
                }
                this.modifiedFields.add(targetIconField);
                if (this._updatePreview) this._updatePreview();
                renderIcons(searchInput.value, filterSelect.value, false);
            };
        };

        const createStaticIconCell = (id: string, targetEl: HTMLElement) => {
            const cell = targetEl.createDiv();
            renderIconCell(id, cell);
        };

        const virtualGrid = new VirtualizedIconGrid<string>({
            container: iconGrid,
            itemSize: cellSize,
            gap: 4,
            renderItem: renderIconCell
        });
        this.virtualGrid = virtualGrid;

        const renderIcons = (search: string, packFilter: string = "all", resetScroll: boolean = true) => {
            recentWrap.empty();
            if (!search && packFilter === "all" && this.plugin.settings.recentlyUsedIcons && this.plugin.settings.recentlyUsedIcons.length > 0) {
                const validRecent = this.plugin.settings.recentlyUsedIcons.filter(id => isValidIconId(id));
                if (validRecent.length > 0) {
                    const recentHeader = recentWrap.createDiv();
                    recentHeader.setCssStyles({
                        fontSize: "0.7em", fontWeight: "700", textTransform: "uppercase", color: "var(--text-accent)",
                        padding: "4px 2px", borderBottom: "1px solid var(--background-modifier-border)",
                        marginBottom: "4px", display: "flex", alignItems: "center", gap: "6px"
                    });
                    const recentIcon = recentHeader.createSpan();
                    obsidian.setIcon(recentIcon, "history");
                    const rsvg = recentIcon.querySelector("svg") as unknown as HTMLElement | null;
                    if (rsvg) rsvg.setCssStyles({ width: "12px", height: "12px" });
                    recentHeader.createSpan({ text: t("modal.color_picker.recently_used") });

                    const recentGrid = recentWrap.createDiv();
                    recentGrid.setCssStyles({ display: "flex", flexWrap: "wrap", gap: "4px", padding: "4px 0" });
                    validRecent.forEach(id => createStaticIconCell(id, recentGrid));

                    const allHeader = recentWrap.createDiv({ text: t("modal.color_picker.all_icons_header") });
                    allHeader.setCssStyles({
                        fontSize: "0.7em", fontWeight: "700", textTransform: "uppercase", color: "var(--text-muted)",
                        padding: "12px 2px 4px", borderBottom: "1px solid var(--background-modifier-border)", marginBottom: "4px"
                    });
                }
            }

            let filtered = allIcons;
            if (packFilter !== "all") {
                if (packFilter === "lucide") {
                    filtered = lucideIcons;
                } else if (packFilter === "animated") {
                    filtered = combinedCustomIds.filter(id => this.plugin.animatedIconService?.isAnimatedIcon(id));
                } else {
                    filtered = combinedCustomIds.filter(id => {
                        const pfx = packByIcon.get(id);
                        if (packFilter === "custom") return pfx === "custom" || !id.includes("-");
                        return pfx === packFilter;
                    });
                }
            }
            if (search) {
                const s = search.toLowerCase();
                filtered = filtered.filter(id => lowerNames.get(id)?.includes(s));
            }
            virtualGrid.setItems(filtered, "No icons found", resetScroll);
        };
        renderIcons("", "all");

        this._addToRecentlyUsed = async (iconId: string) => {
            if (!iconId || !isValidIconId(iconId)) return;
            if (!this.plugin.settings.recentlyUsedIcons) this.plugin.settings.recentlyUsedIcons = [];
            let list = this.plugin.settings.recentlyUsedIcons;
            list = list.filter(i => i !== iconId);
            list.unshift(iconId);
            this.plugin.settings.recentlyUsedIcons = list.slice(0, 12);
            await this.plugin.saveSettings();
        };

        searchInput.oninput = () => {
            if (this.searchTimeout !== null) window.clearTimeout(this.searchTimeout);
            this.searchTimeout = window.setTimeout(() => {
                this.searchTimeout = null;
                renderIcons(searchInput.value, filterSelect.value);
            }, 150);
        };
        filterSelect.onchange = () => renderIcons(searchInput.value, filterSelect.value);

        // ── INHERITANCE TAB ─────────────────────────────────────────────────
        if (this.isFolder && tabPanels["inherit"]) {
            const inh = tabPanels["inherit"];
            new obsidian.Setting(inh).setHeading().setName(t("modal.color_picker.inheritance_options"));
            new obsidian.Setting(inh).setName(t("modal.color_picker.apply_to_subfolders"))
                .setDesc(t("modal.color_picker.apply_to_subfolders.desc"))
                .addToggle(tgl => tgl.setValue(this.folderStyle.applyToSubfolders || false).onChange(v => {
                    this.folderStyle.applyToSubfolders = v;
                    this.modifiedFields.add('applyToSubfolders');
                }));
            new obsidian.Setting(inh).setName(t("modal.color_picker.apply_to_files"))
                .setDesc(t("modal.color_picker.apply_to_files.desc"))
                .addToggle(tgl => tgl.setValue(this.folderStyle.applyToFiles || false).onChange(v => {
                    this.folderStyle.applyToFiles = v;
                    this.modifiedFields.add('applyToFiles');
                }));
        }

        const pr = tabPanels["presets"];
        const prTitle = pr.createEl("h4", { text: t("modal.color_picker.saved_presets"), cls: "cf-section-title" });
        prTitle.setCssStyles({ fontSize: "0.85em", marginBottom: "10px", opacity: "0.8" });

        const presetList = pr.createDiv({ cls: "cf-preset-list" });
        presetList.setCssStyles({
            display: "flex", flexDirection: "column", gap: "6px", marginBottom: "16px",
            maxHeight: "200px", overflowY: "auto", padding: "4px"
        });

        const presets = this.plugin.settings.presets || {};
        const presetNames = Object.keys(presets);

        if (presetNames.length === 0) {
            const emptyPresets = presetList.createDiv({ text: t("modal.color_picker.no_presets"), cls: "cf-empty-state" });
            emptyPresets.setCssStyles({ fontSize: "0.8em", color: "var(--text-muted)", textAlign: "center", padding: "20px" });
        } else {
            presetNames.forEach(name => {
                const pData = presets[name];
                const item = presetList.createDiv({ cls: "cf-preset-item" });
                item.setCssStyles({
                    display: "flex", alignItems: "center", gap: "10px", padding: "8px 12px",
                    borderRadius: "8px", border: "1px solid var(--background-modifier-border)",
                    backgroundColor: "var(--background-secondary-alt)", transition: "all 0.1s ease"
                });

                const colorPrev = item.createDiv();
                colorPrev.setCssStyles({
                    width: "20px", height: "20px", borderRadius: "4px", backgroundColor: pData.hex || "#eb6f92", flexShrink: "0"
                });

                const nameLabel = item.createDiv({ text: name });
                nameLabel.setCssStyles({ flex: "1", fontSize: "0.85em", fontWeight: "600", color: "var(--text-normal)" });

                const applyBtn = item.createEl("button", { text: t("modal.color_picker.apply_preset") });
                applyBtn.setCssStyles({ padding: "2px 8px", fontSize: "0.75em", borderRadius: "4px", cursor: "pointer" });
                applyBtn.onclick = () => {
                    this.folderStyle = { ...pData } as EffectiveStyle & FolderStyle;
                    Object.keys(pData).forEach(key => this.modifiedFields.add(key));
                    this.onOpen();
                };

                const delBtn = item.createEl("button", { cls: "clickable-icon" });
                delBtn.setCssStyles({ padding: "4px", display: "flex", alignItems: "center", justifyContent: "center" });
                obsidian.setIcon(delBtn, "trash-2");
                const delSvg = delBtn.querySelector("svg") as unknown as HTMLElement | null;
                if (delSvg) delSvg.setCssStyles({ width: "14px", height: "14px", color: "var(--text-error)" });
                delBtn.onclick = async (e) => {
                    e.stopPropagation();
                    delete this.plugin.settings.presets[name];
                    await this.plugin.saveSettings();
                    new obsidian.Notice(`Deleted preset: ${name}`);
                    this.onOpen();
                };
            });
        }

        const saveSection = pr.createDiv({ cls: "cf-save-preset-section" });
        saveSection.setCssStyles({
            marginTop: "12px", padding: "12px", borderRadius: "8px",
            border: "1px dashed var(--background-modifier-border)",
            backgroundColor: "rgba(var(--mono-rgb-100), 0.02)"
        });
        const saveTitle = saveSection.createDiv({ text: t("modal.color_picker.save_current_style") });
        saveTitle.setCssStyles({ fontSize: "0.75em", fontWeight: "700", color: "var(--text-muted)", marginBottom: "8px", textTransform: "uppercase" });
        
        const saveRow = saveSection.createDiv();
        saveRow.setCssStyles({ display: "flex", gap: "8px" });
        
        const newPresetInput = saveRow.createEl("input", { type: "text" });
        newPresetInput.placeholder = t("modal.color_picker.preset_placeholder");
        newPresetInput.setCssStyles({ flex: "1", fontSize: "0.85em", padding: "6px 10px", borderRadius: "6px", border: "1px solid var(--background-modifier-border)", background: "var(--background-primary)" });
        
        const savePresetBtn = saveRow.createEl("button", { text: t("modal.color_picker.save_style") });
        savePresetBtn.setCssStyles({ padding: "6px 12px", fontSize: "0.8em", fontWeight: "600", color: "var(--text-on-accent)", background: "var(--interactive-accent)", borderRadius: "6px", border: "none", cursor: "pointer" });
        
        savePresetBtn.onclick = async () => {
            const name = newPresetInput.value.trim();
            if (!name) return;
            if (!this.plugin.settings.presets) this.plugin.settings.presets = {};
            
            const path = this.item.path;
            const existing = (StyleResolver.getStyle(this.plugin, path) || {});
            const finalStyle: FolderStyle = { ...existing };
            
            for (const key of this.modifiedFields) {
                const val = (this.folderStyle as unknown as Record<string, unknown>)[key];
                if (val === undefined || val === null || val === '') {
                    delete (finalStyle as unknown as Record<string, unknown>)[key];
                } else {
                    (finalStyle as unknown as Record<string, unknown>)[key] = val;
                }
            }
            
            this.plugin.settings.presets[name] = finalStyle;
            await this.plugin.saveSettings();
            this.onOpen();
        };

        // ── FOOTER ─────────────────────────────────────────────────────────
        const footer = contentEl.createDiv({ cls: "cf-modal-footer" });
        footer.setCssStyles({
            display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "10px 20px 16px", borderTop: "1px solid var(--background-modifier-border)",
            marginTop: "4px", gap: "8px"
        });
        const clearBtn = footer.createEl("button");
        clearBtn.setText(t("modal.color_picker.clear_style"));
        clearBtn.setCssStyles({
            padding: "7px 14px", borderRadius: "6px", cursor: "pointer", fontSize: "0.85em",
            border: "1px solid var(--background-modifier-border)",
            background: "var(--background-primary)", color: "var(--text-muted)"
        });
        clearBtn.onclick = async () => {
            delete this.plugin.settings.customFolderColors[this.item.path];
            this.plugin.syncCustomFolderColorsMap();
            await this.plugin.saveSettings();
            await this.plugin.generateStyles();
            this.plugin.animatedIconService?.syncAnimatedIcons();
            new obsidian.Notice(`Cleared styling for ${this.item.name}`);
            this.close();
        };
        const saveBtn = footer.createEl("button");
        saveBtn.setText(t("modal.color_picker.save_style"));
        saveBtn.setCssStyles({
            padding: "7px 18px", borderRadius: "6px", cursor: "pointer", fontSize: "0.85em",
            fontWeight: "600", background: "var(--interactive-accent)",
            color: "var(--text-on-accent)", border: "none"
        });
        saveBtn.onclick = async () => {
            const path = this.item.path;
            const existing = (StyleResolver.getStyle(this.plugin, path) || {});
            const finalStyle: FolderStyle = { ...existing };
            
            for (const key of this.modifiedFields) {
                const val = (this.folderStyle as unknown as Record<string, unknown>)[key];
                if (val === undefined || val === null || val === '') {
                    delete (finalStyle as unknown as Record<string, unknown>)[key];
                } else {
                    (finalStyle as unknown as Record<string, unknown>)[key] = val;
                }
            }
            
            if (Object.keys(finalStyle).length === 0) {
                delete this.plugin.settings.customFolderColors[path];
            } else {
                this.plugin.settings.customFolderColors[path] = finalStyle;
            }
            this.plugin.syncCustomFolderColorsMap();
            await this.plugin.saveSettings();
            await this.plugin.generateStyles();
            this.plugin.animatedIconService?.syncAnimatedIcons();
            new obsidian.Notice(`Updated styling for ${this.item.name}`);
            this.close();
        };

        // Activate correct tab
        this._switchTab(this.activeTab, tabBtns, tabPanels);
    }

    _switchTab(id: string, tabBtns?: Record<string, HTMLElement>, tabPanels?: Record<string, HTMLElement>) {
        this.activeTab = id;
        const btns = tabBtns || this._tabBtns;
        const panels = tabPanels || this._tabPanels;
        if (!btns || !panels) return;
        Object.entries(btns).forEach(([k, btn]) => {
            const active = k === id;
            btn.setCssStyles({
                color: active ? "var(--text-normal)" : "var(--text-muted)",
                backgroundColor: active ? "var(--background-modifier-hover)" : "transparent",
                border: active ? "1px solid var(--background-modifier-border)" : "1px solid transparent",
                boxShadow: active ? "0 2px 6px rgba(0, 0, 0, 0.12)" : "none"
            });
            const svg = btn.querySelector("svg") as unknown as HTMLElement | null;
            if (svg) {
                svg.setCssStyles({ color: active ? "var(--interactive-accent)" : "var(--text-muted)" });
            }
        });
        Object.entries(panels).forEach(([k, p]) => { p.setCssStyles({ display: k === id ? "block" : "none" }); });
    }

    _refreshIconSelection(id: string, curIconBox: HTMLElement) {
        curIconBox.empty();
        const rawSvg = id ? this.plugin.iconManager.getRawIconSvg(id) : null;
        if (rawSvg) {
            const cleanSvg = rawSvg.includes('\\"') ? rawSvg.replace(/\\"/g, '"') : rawSvg;
            // eslint-disable-next-line no-unsanitized/method -- Contextual fragment is safe here as svg content comes from curated internal asset maps or local files
            const frag = activeDocument.createRange().createContextualFragment(cleanSvg);
            const svgEl = frag.querySelector("svg");
            if (svgEl) {
                svgEl.removeAttribute("width");
                svgEl.removeAttribute("height");
                const effectiveIconColor = this.folderStyle.iconColor || this.folderStyle.hex || "#fff";
                const isMeteo = id.startsWith('meteocons-') || id.startsWith('meteocons:') || id.startsWith('meteocons_');
                const isGenerative = id.startsWith('generative-') || id.startsWith('generative:') || id.startsWith('generative_');
                const isUseAnimations = id.startsWith('useanimations-') || id.startsWith('useanimations:') || id.startsWith('useanimations_') || id.startsWith('ua-');
                (svgEl as unknown as HTMLElement).setCssStyles({
                    width: "22px", height: "22px",
                    color: effectiveIconColor,
                    ...(isMeteo ? { transform: "scale(1.45)", transformOrigin: "center center" } : (isGenerative ? { transform: "scale(1.2)", transformOrigin: "center center" } : (isUseAnimations ? { transform: "scale(1.15)", transformOrigin: "center center" } : {})))
                });
                curIconBox.appendChild(svgEl);
            }
        } else {
            obsidian.setIcon(curIconBox, id || (this.isFolder ? "folder" : "file"));
            const s = curIconBox.querySelector("svg") as unknown as HTMLElement | null;
            if (s) {
                const effectiveIconColor = this.folderStyle.iconColor || this.folderStyle.hex || "#fff";
                s.setCssStyles({ width: "22px", height: "22px", color: effectiveIconColor });
            }
        }
        if (this._curIconNameEl) this._curIconNameEl.setText(id || (this.isFolder ? "folder" : "file"));
    }

    onClose() {
        if (this.searchTimeout !== null) {
            window.clearTimeout(this.searchTimeout);
            this.searchTimeout = null;
        }
        this.virtualGrid?.destroy();
        this.virtualGrid = null;
        this.contentEl.empty();
    }
}
