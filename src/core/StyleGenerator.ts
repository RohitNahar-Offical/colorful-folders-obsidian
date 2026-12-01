import { AutoIconData, ColorfulFoldersSettings, FolderStyle, IColorfulFoldersPlugin, StyleContext } from '../common/types';
import { PALETTES, DEFAULT_ICON_PACK_ORDER } from '../common/constants';
import { hexToRgbObj, safeEscape, stripIconPrefix } from '../common/utils';
import * as obsidian from 'obsidian';
import { NotebookNavigatorIntegration } from '../integrations/NotebookNavigator';
import { TagColorSync } from '../integrations/TagColorSync';
import { OutlineSync } from '../integrations/OutlineSync';

import { countItems } from '../common/VaultUtils';
import { isDarkMode, getCurrentPalette, ColorResolver } from './ColorResolver';
import { generateGlobalBaseCss, generateDividerCss, generateStealthCss } from './BaseCssGenerator';
import { CssGrouper } from './CssGrouper';
import { StyleResolver } from './StyleResolver';
import { RainbowManager } from './RainbowManager';
import { IconPackIndex } from './IconPackIndex';

import { LRUCache } from '../common/LRUCache';

export class StyleGenerator {
    plugin: IColorfulFoldersPlugin;
    settings: ColorfulFoldersSettings;
    app: obsidian.App;

    private static readonly CF_FILE_TEXT_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width: 18px; height: 18px; opacity: 0.85;"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>`;
    private static readonly NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    private static readonly CF_FILE_TEXT_ICON_MASK_URL = `url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23000000%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M14.5%202H6a2%202%200%200%200-2%202v16a2%202%200%200%202%202h12a2%202%200%200%202-2V7.5L14.5%202z%22%2F%3E%3Cpolyline%20points%3D%2214%202%2014%208%2020%208%22%2F%3E%3C%2Fsvg%3E")`;
    private static readonly SPACED_TEXT_CSS = `
        letter-spacing: 1px !important;
        word-spacing: 2px !important;
    `;

    private _pathEscapeCache = new LRUCache<string, string>(1024);
    private _cachedGlobalBaseCss: { key: string; css: string } | null = null;
    private _cachedDividerCss: { key: string; css: string } | null = null;
    private _cachedStealthCss: { key: string; css: string } | null = null;
    private _folderColorsForTags = new Map<string, string>();

    private _cachedPalette: { rgb: string, hex: string }[] | null = null;
    private _cachedPaletteKey = '';

    constructor(plugin: IColorfulFoldersPlugin) {
        this.plugin = plugin;
        this.settings = plugin.settings;
        this.app = plugin.app;

        if (!this.plugin.heatmapCache) {
            this.plugin.heatmapCache = new Map<string, number>();
        }
    }

    private getSafeEscape(path: string): string {
        let escaped = this._pathEscapeCache.get(path);
        if (escaped === undefined) {
            escaped = safeEscape(path);
            this._pathEscapeCache.set(path, escaped);
        }
        return escaped;
    }

    private isValidIconStr(id: string | null | undefined): boolean {
        if (!id) return false;
        return this.plugin.iconManager.isValidIcon(id);
    }

    private _cachedPackOrderKey: string = '';
    private _cachedEffectivePackOrder: string[] = [];
    private _lastOrderRef: string[] | null = null;
    private _lastOrderLen = -1;
    private _lastWide = false;

    private getEffectivePackOrder(): string[] {
        const order = this.settings.iconPackPriorityOrder || DEFAULT_ICON_PACK_ORDER;
        const isWide = !!this.settings.wideAutoIcons;
        if (this._lastOrderRef === order && this._lastOrderLen === order.length && this._lastWide === isWide) {
            return this._cachedEffectivePackOrder;
        }
        const key = `${isWide ? 'w' : 'n'}::${order.join(',')}`;

        if (this._cachedPackOrderKey === key) {
            this._lastOrderRef = order;
            this._lastOrderLen = order.length;
            this._lastWide = isWide;
            return this._cachedEffectivePackOrder;
        }

        let effective = [...order];
        if (isWide) {
            effective = effective.filter(p => p !== 'emoji').concat(['emoji']);
        }

        this._cachedPackOrderKey = key;
        this._cachedEffectivePackOrder = effective;
        this._lastOrderRef = order;
        this._lastOrderLen = order.length;
        this._lastWide = isWide;
        return effective;
    }

    public resolveAutoIconCandidate(data: AutoIconData | null): string {
        if (!data) return "";

        const userOrder = this.getEffectivePackOrder();
        const baseLucideValid = data.lucide ? this.isValidIconStr(data.lucide) : false;
        let packHitResolved = false;
        let packHit: string | null = null;
        let packHitValid = false;

        for (let i = 0; i < userOrder.length; i++) {
            const packId = userOrder[i];
            if (packId === 'emoji') {
                if (data.emoji) return data.emoji;
            } else {
                if (data.lucide && baseLucideValid && IconPackIndex.matchesPackId(data.lucide, packId)) {
                    return data.lucide;
                }
                if (data.lucides && data.lucides.length > 0) {
                    for (let j = 0; j < data.lucides.length; j++) {
                        const ic = data.lucides[j];
                        if (IconPackIndex.matchesPackId(ic, packId) && this.isValidIconStr(ic)) return ic;
                    }
                }
                if (data.lucide && this.plugin.iconManager) {
                    if (!packHitResolved) {
                        packHitResolved = true;
                        const candidateKey = stripIconPrefix(data.lucide);
                        packHit = this.plugin.iconManager.findIconInPacks(candidateKey);
                        packHitValid = packHit ? this.isValidIconStr(packHit) : false;
                    }
                    if (packHit && packHitValid && IconPackIndex.matchesPackId(packHit, packId)) {
                        return packHit;
                    }
                }
            }
        }

        if (data.lucide) return data.lucide;
        if (data.emoji) return data.emoji;
        return "";
    }

    private prepareContext(): StyleContext | null {
        const root = this.app.vault.getRoot();
        if (!root) return null;

        const isDark = isDarkMode();
        const lightBrightness = (this.settings.lightModeBrightness || 0) / 100;
        const darkBrightness = (this.settings.darkModeBrightness || 0) / 100;
        const brightnessAmount = isDark ? darkBrightness : lightBrightness;

        const iconScale = this.settings.iconScale || 1.0;
        const wideScale = this.settings.wideAutoIcons ? 1.05 : 1.0;
        const folderIconW = `calc(1.3em * ${iconScale * wideScale})`;
        const effFileIconW = `calc(1.3em * ${iconScale * wideScale})`;
        const nnIconScale = this.settings.notebookNavigatorIconScale ?? 1.0;
        const nnIconW = `calc(1.1em * ${nnIconScale * wideScale})`;

        const cpRes = getCurrentPalette(this.settings, this._cachedPalette, this._cachedPaletteKey);
        const currentPalette = cpRes.palette;
        this._cachedPalette = currentPalette;
        this._cachedPaletteKey = cpRes.newKey;

        const excludeFolders = this.plugin.parsedExclusionList || new Set<string>();

        const activePairs = new Map<string, { text?: string; icon?: string }>();
        const rawPairs = this.settings.palettePairs;
        if (rawPairs) {
            for (const hex in rawPairs) {
                if (Object.prototype.hasOwnProperty.call(rawPairs, hex)) {
                    const p = rawPairs[hex];
                    if (p && p.auto !== true && (p.text || p.icon)) {
                        activePairs.set(hex.toLowerCase(), p);
                    }
                }
            }
        }

        return {
            isDark,
            brightnessAmount,
            currentPalette,
            heatmapData: this.calculateHeatmapData(),
            excludeFolders,
            effFileIconW,
            folderIconW,
            nnIconW,
            now: Date.now(),
            activePairs
        };
    }

    private calculateHeatmapData(): Map<string, number> {
        let heatmapData: Map<string, number> = new Map();
        if (this.settings.colorMode === "heatmap") {
            if (this.plugin.heatmapCache && this.plugin.heatmapCache.size > 0) {
                heatmapData = this.plugin.heatmapCache;
            } else {
                if (!this.plugin.heatmapCache) this.plugin.heatmapCache = new Map();
                heatmapData = this.plugin.heatmapCache;
                // Vault Enumeration: Used strictly to calculate folder activity for the "Heatmap" feature.
                // This builds a local cache of modification times to determine folder colors.
                const files = this.app.vault.getFiles();
                for (let i = 0, len = files.length; i < len; i++) {
                    const f = files[i];
                    if (f.path.startsWith('.') || f.path.includes('/.')) continue;
                    let p = f.parent;
                    const mtime = f.stat.mtime;
                    while (p) {
                        if ((heatmapData.get(p.path) || 0) < mtime) {
                            heatmapData.set(p.path, mtime);
                        } else {
                            break;
                        }
                        p = p.parent;
                    }
                }
                this.plugin.heatmapCache = heatmapData;
            }
        }
        return heatmapData;
    }




    getStyle(path: string): FolderStyle | null {
        return StyleResolver.getStyle(this.plugin, path);
    }





    private async traverse(folder: obsidian.TFolder, depth: number, validIndex: number, rootIndex: number, passedColor: { rgb: string, hex: string } | null, inheritedStyle: FolderStyle | null, context: StyleContext, grouper: CssGrouper, cumulativeTintOp: number = 0, yieldState: { lastYield: number }) {
        if (performance.now() - yieldState.lastYield > 12) {
            await new Promise((resolve) => window.setTimeout(resolve, 0));
            yieldState.lastYield = performance.now();
        }
        const copyFolders: obsidian.TFolder[] = [];
        const copyFiles: obsidian.TFile[] = [];
        for (let i = 0; i < folder.children.length; i++) {
            const child = folder.children[i];
            
            // Exclude hidden folders and files (like .smart-env, .git, .obsidian)
            if (child.name.startsWith('.')) continue;

            if (child instanceof obsidian.TFolder) {
                copyFolders.push(child);
            } else if (child instanceof obsidian.TFile) {
                copyFiles.push(child);
            }
        }
        copyFolders.sort((a, b) => StyleGenerator.NAME_COLLATOR.compare(a.name, b.name));
        copyFiles.sort((a, b) => StyleGenerator.NAME_COLLATOR.compare(a.name, b.name));

        const currentPalette = context.currentPalette;
        const isDark = context.isDark;
        const heatmapData = context.heatmapData;
        const excludeFolders = context.excludeFolders;
        const effFileIconW = context.effFileIconW;
        const folderIconW = context.folderIconW;

        const useGlass = this.settings.glassmorphism;
        const cycleOff = this.settings.cycleOffset || 0;
        const outlineOnly = this.settings.outlineOnly;
        const tintOp = this.settings.tintOpacity;
        const autoColorFiles = outlineOnly ? false : this.settings.autoColorFiles;
        const autoIcons = this.settings.autoIcons;
        const baseThick = this.settings.pathLineThickness ?? 2.0;
        const folderThick = baseThick + 0.5;
        const activeFolderThick = baseThick + 2.0;
        const extraTypographyCssFiles = (this.settings.spacedTextMode === 'both' || this.settings.spacedTextMode === 'files') ? StyleGenerator.SPACED_TEXT_CSS : '';
        const extraTypographyCssFolders = (this.settings.spacedTextMode === 'both' || this.settings.spacedTextMode === 'folders') ? StyleGenerator.SPACED_TEXT_CSS : '';

        // Process Files
        for (const child of copyFiles) {
                const fileStyle = this.getStyle(child.path);
                const hasCustomStyle = !!(fileStyle && (fileStyle.hex || fileStyle.iconId || fileStyle.activeIconId || fileStyle.iconColor || fileStyle.textColor || fileStyle.textGradient || fileStyle.isBold || fileStyle.isItalic));
                const hasInherited = !!(inheritedStyle && inheritedStyle.applyToFiles);
                const isColorTextActive = this.settings.colorText !== 'none' && this.settings.colorText !== false;
                const needsProcessing = hasCustomStyle || hasInherited || autoColorFiles || autoIcons || isColorTextActive || (passedColor !== null) || (this.settings.notebookNavigatorSupport && this.settings.notebookNavigatorFileBackground) || !!this.settings.globalBackgroundColor;

                if (!needsProcessing) {
                    continue;
                }

                const safePath = this.getSafeEscape(child.path);
                const parentName = child.parent?.name;
                const isFolderNote = !!(parentName && (child.basename === parentName || child.basename === 'index' || child.basename === '_about_'));
                const color = ColorResolver.resolveColor(
                    child.path,
                    child.name,
                    true,
                    depth,
                    validIndex,
                    0,
                    fileStyle,
                    inheritedStyle,
                    passedColor,
                    this.settings.colorMode,
                    cycleOff,
                    currentPalette,
                    child.stat.mtime,
                    this.settings.globalBackgroundColor || "",
                    this.settings.autoColorFiles,
                    this.settings.notebookNavigatorSupport && this.settings.notebookNavigatorFileBackground,
                    this.settings.fileColorMode,
                    context.now
                );

                const hasExplicitFileOpacity = fileStyle?.opacity !== undefined && fileStyle.opacity > 0;
                const shouldColorNative = this.settings.autoColorFiles || hasExplicitFileOpacity;
                const shouldColorNN = this.settings.notebookNavigatorSupport && (this.settings.notebookNavigatorFileBackground || hasExplicitFileOpacity);

                const activeStyle = fileStyle || (inheritedStyle && inheritedStyle.applyToFiles ? inheritedStyle : null);
                const iconColor = fileStyle?.iconColor || (inheritedStyle?.applyToFiles && inheritedStyle.iconColor) || null;

                const op = ColorResolver.resolveOpacity(
                    true,
                    depth,
                    fileStyle,
                    inheritedStyle,
                    this.settings.fileBackgroundOpacity,
                    this.settings.rootOpacity,
                    this.settings.subfolderOpacity,
                    this.settings.rootStyle,
                    this.settings.autoColorFiles,
                    this.settings.notebookNavigatorSupport && this.settings.notebookNavigatorFileBackground,
                    isDark
                );

                const isAiFileIcon = !!(fileStyle?.iconSource === 'embedding' || (typeof fileStyle?.iconSource === 'string' && fileStyle.iconSource.startsWith('ai')));
                const rawFileIcon = (fileStyle?.iconId && this.isValidIconStr(fileStyle.iconId)) ? fileStyle.iconId : null;
                const rawInheritedFileIcon = (inheritedStyle?.applyToFiles && inheritedStyle?.iconId && this.isValidIconStr(inheritedStyle.iconId)) ? inheritedStyle.iconId : null;

                let iconId = "";
                if (isAiFileIcon) {
                    if (this.settings.autoIcons) {
                        const autoData = this.plugin.iconManager.getAutoIconData(child.name, child.path, true);
                        const candidate = autoData ? this.resolveAutoIconCandidate(autoData) : "";
                        iconId = candidate || rawFileIcon || rawInheritedFileIcon || "";
                    } else {
                        iconId = rawFileIcon || rawInheritedFileIcon || "";
                    }
                } else {
                    let autoIcon = "";
                    if (this.settings.autoIcons) {
                        const customUserRuleFile = this.plugin.iconManager.getAutoIconData(child.name, child.path, true);
                        if (customUserRuleFile) {
                            autoIcon = this.resolveAutoIconCandidate(customUserRuleFile);
                        }
                    }
                    iconId = rawFileIcon || rawInheritedFileIcon || autoIcon || "";
                }

                const textNative = ColorResolver.resolveTextColor(
                    true,
                    depth,
                    color.hex,
                    color.rgb,
                    fileStyle,
                    inheritedStyle,
                    isDark,
                    context.brightnessAmount,
                    this.settings.rootStyle,
                    outlineOnly,
                    this.settings.colorText === 'all' || this.settings.colorText === 'files' || this.settings.colorText === true || this.settings.colorText === undefined
                );

                const textNN = textNative;

                const isBold = fileStyle?.isBold !== undefined ? fileStyle.isBold : (inheritedStyle?.applyToFiles ? inheritedStyle.isBold : false);
                const isItalic = fileStyle?.isItalic !== undefined ? fileStyle.isItalic : (inheritedStyle?.applyToFiles ? inheritedStyle.isItalic : false);

                const fileBgAlpha = op;

                const activeBg = (this.settings.useCustomActiveColor && this.settings.customActiveBg) ? this.settings.customActiveBg : `rgba(${color.rgb}, ${useGlass ? 0.22 : 0.18})`;
                const activeText = (this.settings.useCustomActiveColor && this.settings.customActiveText) ? this.settings.customActiveText : textNative;

                const effFileIconColor = iconColor || color.hex || textNative;

                let fileRowCss = `
                    --cf-color: ${color.hex};
                    --cf-color-rgb: ${color.rgb};
                    --cf-icon-color: ${effFileIconColor};
                    --cf-animated-icon-size: calc(${effFileIconW} * 1.15);
                    ${shouldColorNative ? `
                        background-color: var(--cf-file-bg, rgba(${color.rgb}, ${fileBgAlpha})) !important;
                        --nav-item-background: var(--cf-file-bg, rgba(${color.rgb}, ${fileBgAlpha}));
                        border-left: ${baseThick}px solid rgba(${color.rgb}, 0.4) !important;
                        --cf-selection-bg: rgba(${color.rgb}, ${Math.min(1.0, fileBgAlpha + 0.15)});
                    ` : `
                        background-color: var(--cf-file-bg, transparent) !important;
                        --nav-item-background: var(--cf-file-bg, transparent);
                        border-left: none !important;
                    `}
                    opacity: 1.0 !important;
                    border-radius: 4px;
                    --nav-tag-background: var(--cf-tag-bg, rgba(${color.rgb}, 0.15)) !important;
                    --nav-tag-color: var(--cf-tag-color, ${textNative}) !important;
                    --cf-active-bg: ${activeBg};
                    --cf-active-color: ${activeText};
                    --cf-active-rgb: ${color.rgb};
                `;

                let fileTextCss = `
                    color: var(--cf-file-color, ${textNative}) !important;
                    font-weight: ${isBold ? (this.settings.folderTextWeight ?? 800) : 'normal'} !important;
                    font-style: ${isItalic ? 'italic' : 'normal'} !important;
                    ${extraTypographyCssFiles}
                `;

                if (activeStyle && activeStyle.textGradient && activeStyle.textGradientEnd) {
                    const startCol = activeStyle.textColor || color.hex;
                    const stops = RainbowManager.resolveCustomStops(startCol, activeStyle.textGradientEnd, activeStyle.rainbowBrightness, isDark);
                    fileTextCss = RainbowManager.buildGradientCss(stops, {
                        angle: this.settings.rainbowGradientAngle ?? 90,
                        isDark,
                        isBold,
                        isItalic,
                        extraCss: extraTypographyCssFiles
                    });
                }

                const fileRowSels = [
                    `.nav-file-title[data-path="${safePath}"]:not(.nn-file):not(.fn-hidden):not(.cf-fn-hidden):not([style*="display: none"]):not([style*="display:none"])`,
                    `.tree-item-self[data-path="${safePath}"]:not(.nn-file):not(.nn-navitem):not(.fn-hidden):not(.cf-fn-hidden):not([style*="display: none"]):not([style*="display:none"])`
                ];
                grouper.add(fileRowCss, fileRowSels, `fileRow_${color.hex}_${effFileIconColor.replace(/\s+/g, '')}_${textNative.replace(/\s+/g, '')}_${fileBgAlpha}_${shouldColorNative ? 1 : 0}_${baseThick}`);

                const fileTextSels = [
                    `.nav-file-title[data-path="${safePath}"]:not(.nn-file) .nav-file-title-content`,
                    `.tree-item-self[data-path="${safePath}"]:not(.nn-file):not(.nn-navitem) .tree-item-inner`
                ];
                grouper.add(fileTextCss, fileTextSels, `fileText_${activeStyle?.textGradient ? 'grad' : 'norm'}_${isBold}_${isItalic}_${textNative.replace(/\s+/g, '')}`);

                const fileTagSels = [
                    `[data-path="${safePath}"] .nav-file-tag`,
                    `[data-path="${safePath}"] .tree-item-flair`
                ];
                grouper.add(`
                    background-color: var(--cf-tag-bg, rgba(${color.rgb}, 0.15)) !important;
                    color: var(--cf-tag-color, ${textNative}) !important;
                    font-size: 10px !important;
                `, fileTagSels, `fileTag_${color.hex}_${textNative.replace(/\s+/g, '')}`);

                if (NotebookNavigatorIntegration.isSupported(this.settings)) {
                    const isEmoji = this.plugin.iconManager.isEmojiIcon(iconId);
                    const iconSvg = !isEmoji && iconId ? this.plugin.iconManager.getIconSvg(iconId, true) : "";

                    NotebookNavigatorIntegration.generateIntegratedStyles(
                        grouper,
                        child.path,
                        false,
                        color,
                        fileBgAlpha,
                        textNN,
                        iconId,
                        iconColor,
                        isEmoji,
                        iconSvg,
                        activeBg,
                        activeText,
                        isBold,
                        isItalic,
                        shouldColorNN,
                        useGlass,
                        tintOp,
                        baseThick,
                        this.settings.notebookNavigatorOutlineOnly,
                        false,
                        context.nnIconW,
                        this.settings.activeGlow !== false
                    );
                }

                if (iconId || autoIcons) {
                    grouper.add(`
                        display: none !important;
                    `, [
                        `body .nav-files-container .nav-file-title[data-path="${safePath}"] > .tree-item-icon:not(.collapse-indicator):not(.collapse-icon)`,
                        `body .nav-files-container .tree-item-self[data-path="${safePath}"] > .tree-item-icon:not(.collapse-indicator):not(.collapse-icon)`
                    ], 'hideNativeTreeIcon');
                }

                const fileIconSels = fileTextSels.map(s => s + '::before');

                if (iconId) {
                    const isAnimated = !!this.plugin.animatedIconService?.isAnimatedIcon(iconId);
                    if (isAnimated) {
                        this.plugin.animatedIconService?.registerActiveAnimatedTarget(child.path, iconId, 'both');
                    } else {
                        const isCustomEmoji = this.plugin.iconManager.isEmojiIcon(iconId);

                        if (isCustomEmoji) {
                            grouper.addLazy(`fileIcon_${iconId}_emoji_${effFileIconW}`, fileIconSels, () => `
                                content: "${iconId} " !important;
                                display: inline-flex !important;
                                align-items: center !important;
                                justify-content: center !important;
                                align-self: center !important;
                                flex-shrink: 0 !important;
                                height: ${effFileIconW} !important;
                                width: ${effFileIconW} !important;
                                margin-right: 4px !important;
                            `);
                        } else {
                            const effColor = iconColor || color.hex || textNative;
                            grouper.addLazy(`fileIcon_${iconId}_svg_${effFileIconW}_${effColor}`, fileIconSels, () => {
                                const maskUrl = this.plugin.iconManager.getMaskDataUri(iconId);
                                if (!maskUrl) return "";
                                return `
                                    content: '' !important;
                                    display: inline-flex !important;
                                    align-self: center !important;
                                    flex-shrink: 0 !important;
                                    width: ${effFileIconW} !important;
                                    height: ${effFileIconW} !important;
                                    margin-right: 4px !important;
                                    background-color: ${effColor} !important;
                                    -webkit-mask-image: ${maskUrl} !important;
                                    mask-image: ${maskUrl} !important;
                                    -webkit-mask-repeat: no-repeat !important;
                                    mask-repeat: no-repeat !important;
                                    -webkit-mask-position: center !important;
                                    mask-position: center !important;
                                    -webkit-mask-size: contain !important;
                                    mask-size: contain !important;
                                    opacity: 0.85 !important;
                                `;
                            });
                        }
                    }
                } else if (autoIcons) {
                    const effColor = iconColor || color.hex || textNative;
                    grouper.addLazy(`fileIcon_defaultSvg_${effFileIconW}_${effColor}`, fileIconSels, () => {
                        const fileTextMask = this.plugin.iconManager.getMaskDataUri("lucide-file-text") || this.plugin.iconManager.getMaskDataUri("file-text") || StyleGenerator.CF_FILE_TEXT_ICON_MASK_URL;
                        return `
                            content: '' !important;
                            display: inline-flex !important;
                            align-self: center !important;
                            flex-shrink: 0 !important;
                            width: ${effFileIconW} !important;
                            height: ${effFileIconW} !important;
                            margin-right: 4px !important;
                            background-color: ${effColor} !important;
                            -webkit-mask-image: ${fileTextMask} !important;
                            mask-image: ${fileTextMask} !important;
                            -webkit-mask-repeat: no-repeat !important;
                            mask-repeat: no-repeat !important;
                            -webkit-mask-position: center !important;
                            mask-position: center !important;
                            -webkit-mask-size: contain !important;
                            mask-size: contain !important;
                            opacity: 0.85 !important;
                        `;
                    });
                }

                const activeFileIcon = (fileStyle?.activeIconId && this.isValidIconStr(fileStyle.activeIconId)) ? fileStyle.activeIconId : null;
                if (activeFileIcon) {
                    const isActiveAnimated = !!this.plugin.animatedIconService?.isAnimatedIcon(activeFileIcon);
                    const activeNnRowSel = `body .notebook-navigator .nn-file.is-active[data-path="${safePath}"]:not(.nn-header)`;
                    const activeFileRowSels = [
                        `body .nav-files-container .nav-file-title.is-active[data-path="${safePath}"]:not(.nn-file)`,
                        `body .nav-files-container .tree-item-self.is-active[data-path="${safePath}"]:not(.nav-folder-title):not(.nn-file):not(.nn-navitem)`,
                        activeNnRowSel
                    ];
                    const activeFileSels = [
                        `${activeFileRowSels[0]} .nav-file-title-content::before`,
                        `${activeFileRowSels[1]} .tree-item-inner::before`
                    ];
                    const activeNnIconSels = [
                        `${activeNnRowSel} .nn-file-icon-slot`,
                        `${activeNnRowSel} .nn-file-icon:not(.nn-file-icon-slot *)`,
                        `${activeNnRowSel} .nn-icon-container`
                    ];
                    const activeFileRenderSels = [...activeFileSels, ...activeNnIconSels];

                    // A file's active icon must not replace its default animated icon
                    // while the file is inactive, regardless of the other icon's type.
                    grouper.add(`
                        display: none !important;
                    `, activeFileRowSels.map(s => `${s} .cf-live-animated-icon:not(.cf-animated-active-file)`), 'activeFileIcon_hideDefaultLive');
                    grouper.add(`
                        display: none !important;
                    `, [
                        ...activeFileRowSels.slice(0, 2).map(s => `${s} > .tree-item-icon:not(.collapse-indicator):not(.collapse-icon)`),
                        ...activeNnIconSels.flatMap(s => [
                            `${s} > svg:not(.cf-live-animated-icon)`,
                            `${s} > span:not(.cf-live-animated-icon)`
                        ])
                    ], 'activeFileIcon_hideNative');

                    if (isActiveAnimated) {
                        this.plugin.animatedIconService?.registerActiveAnimatedTarget(child.path, activeFileIcon, 'active');
                        grouper.add(`
                            display: none !important;
                        `, [
                            `body .nav-files-container .nav-file-title[data-path="${safePath}"]:not(.is-active):not(.nn-file) .cf-live-animated-icon.cf-animated-active-file`,
                            `body .nav-files-container .tree-item-self[data-path="${safePath}"]:not(.is-active):not(.nav-folder-title):not(.nn-file):not(.nn-navitem) .cf-live-animated-icon.cf-animated-active-file`,
                            `body .notebook-navigator .nn-file[data-path="${safePath}"]:not(.is-active):not(.nn-header) .cf-live-animated-icon.cf-animated-active-file`
                        ], 'activeFileIcon_hideInactiveLive');
                        grouper.add(`
                            display: none !important;
                            content: none !important;
                            -webkit-mask-image: none !important;
                            mask-image: none !important;
                            width: 0 !important;
                            height: 0 !important;
                        `, activeFileSels, 'activeFileIcon_animatedSuppress');
                        grouper.add(`
                            content: none !important;
                            background-color: transparent !important;
                            -webkit-mask-image: none !important;
                            mask-image: none !important;
                        `, activeNnIconSels, 'activeFileIcon_animatedNnSuppress');
                    } else {
                        const isActiveCustomEmoji = this.plugin.iconManager.isEmojiIcon(activeFileIcon);
                        if (isActiveCustomEmoji) {
                            grouper.add(`
                                content: "${activeFileIcon} " !important;
                                display: inline-flex !important;
                                align-items: center !important;
                                justify-content: center !important;
                                align-self: center !important;
                                flex-shrink: 0 !important;
                                height: ${effFileIconW} !important;
                                width: ${effFileIconW} !important;
                                margin-right: 4px !important;
                                background-color: transparent !important;
                                -webkit-mask-image: none !important;
                                mask-image: none !important;
                            `, activeFileRenderSels, `activeFileIcon_${activeFileIcon}_emoji_${effFileIconW}`);
                        } else {
                            const activeMaskUrl = this.plugin.iconManager.getMaskDataUri(activeFileIcon);
                            if (activeMaskUrl) {
                                grouper.add(`
                                    content: '' !important;
                                    display: inline-flex !important;
                                    align-self: center !important;
                                    flex-shrink: 0 !important;
                                    width: ${effFileIconW} !important;
                                    height: ${effFileIconW} !important;
                                    margin-right: 4px !important;
                                    background-color: var(--cf-active-color, ${iconColor || color.hex || textNative}) !important;
                                    -webkit-mask-image: ${activeMaskUrl} !important;
                                    mask-image: ${activeMaskUrl} !important;
                                    -webkit-mask-repeat: no-repeat !important;
                                    mask-repeat: no-repeat !important;
                                    -webkit-mask-position: center !important;
                                    mask-position: center !important;
                                    -webkit-mask-size: contain !important;
                                    mask-size: contain !important;
                                    opacity: 1.0 !important;
                                `, activeFileRenderSels, `activeFileIcon_${activeFileIcon}_svg_${effFileIconW}`);
                            }
                        }
                    }
                }

                const activeGlowEnabled = this.settings.activeGlow !== false;
                if (isFolderNote) {
                    const safeFolderPath = this.getSafeEscape(folder.path);
                    const parentFolderStyle = this.getStyle(folder.path);
                    const parentFolderColor = passedColor || ColorResolver.resolveColor(
                        folder.path,
                        folder.name,
                        false,
                        depth,
                        depth === 1 ? rootIndex : 0,
                        0,
                        parentFolderStyle,
                        null,
                        null,
                        this.settings.colorMode,
                        cycleOff,
                        currentPalette,
                        0,
                        this.settings.globalBackgroundColor || "",
                        false,
                        false,
                        "hierarchy",
                        context.now
                    );
                    const parentActiveBg = (this.settings.useCustomActiveColor && this.settings.customActiveBg) ? this.settings.customActiveBg : `rgba(${parentFolderColor.rgb}, ${useGlass ? 0.22 : 0.18})`;
                    const parentActiveText = (this.settings.useCustomActiveColor && this.settings.customActiveText) ? this.settings.customActiveText : (parentFolderStyle?.textColor || parentFolderColor.hex);

                    grouper.add(`
                        background-color: var(--cf-active-bg, ${parentActiveBg}) !important;
                        color: var(--cf-active-color, ${parentActiveText}) !important;
                        outline: 1px solid ${activeGlowEnabled ? (useGlass ? `rgba(${parentFolderColor.rgb}, 0.45)` : `rgba(${parentFolderColor.rgb}, 0.35)`) : "transparent"} !important;
                        outline-offset: -1px !important;
                        ${activeGlowEnabled ? (useGlass ? `
                            background-image: linear-gradient(135deg, rgba(255, 255, 255, 0.16) 0%, rgba(${parentFolderColor.rgb}, 0.12) 50%, rgba(${parentFolderColor.rgb}, 0.24) 100%) !important;
                            backdrop-filter: blur(16px) saturate(180%) !important;
                            -webkit-backdrop-filter: blur(16px) saturate(180%) !important;
                            box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.35), inset 0 -1px 1px rgba(0, 0, 0, 0.15), 0 4px 14px rgba(0, 0, 0, 0.2), 0 0 12px rgba(${parentFolderColor.rgb}, 0.35) !important;
                        ` : `
                            box-shadow: 0 0 10px rgba(${parentFolderColor.rgb}, 0.3) !important;
                        `) : `
                            box-shadow: none !important;
                        `}
                    `, [
                        `body .nav-files-container .nav-folder-title.cf-is-active[data-path="${safeFolderPath}"]`,
                        `body .nav-files-container .tree-item-self.cf-is-active[data-path="${safeFolderPath}"]`
                    ]);

                    grouper.add(`
                        background-color: var(--cf-active-color, ${parentActiveText}) !important;
                    `, [
                        `body .nav-files-container .nav-folder.cf-active-parent > .nav-folder-title[data-path="${safeFolderPath}"]::before`,
                        `body .nav-files-container .tree-item.cf-active-parent > .tree-item-self[data-path="${safeFolderPath}"]:not(.nn-navitem)::before`
                    ]);

                    if (this.settings.notebookNavigatorSupport) {
                        grouper.add(`
                            background-color: var(--cf-active-bg, ${parentActiveBg}) !important;
                            color: var(--cf-active-color, ${parentActiveText}) !important;
                            border-left: ${activeFolderThick}px solid var(--cf-active-color, ${parentActiveText}) !important;
                            box-sizing: border-box !important;
                            box-shadow: none !important;
                            border-radius: 0 !important;
                        `, [
                            `.notebook-navigator .nn-navitem.cf-active-parent > .nn-virtual-container[data-path="${safeFolderPath}"]`
                        ]);
                    }
                    if (activeGlowEnabled && useGlass) {
                        grouper.add(`
                            outline: 1px solid rgba(${color.rgb}, 0.3) !important;
                            outline-offset: -1px !important;
                            backdrop-filter: blur(12px) saturate(160%) !important;
                            -webkit-backdrop-filter: blur(12px) saturate(160%) !important;
                            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 4px 12px rgba(0,0,0,0.2) !important;
                        `, [
                            `body .nav-files-container .nav-file-title.is-active[data-path="${safePath}"]:not(.nn-file)`,
                            `body .nav-files-container .tree-item-self.is-active[data-path="${safePath}"]:not(.nav-folder-title):not(.nn-file)`
                        ]);
                    }
                }
            }

        // Folder logic — tint is emitted per-child inside the loop below (using child's own color)

        let validFolderIndex = 0;
        for (let i = 0; i < copyFolders.length; i++) {


            const child = copyFolders[i];
            if (excludeFolders.has(child.name.toLowerCase())) {
                await this.traverse(child, depth + 1, validFolderIndex, (depth === 0 ? validFolderIndex : rootIndex), passedColor, inheritedStyle, context, grouper, cumulativeTintOp, yieldState);
                validFolderIndex++;
                continue;
            }

            const customStyle = this.getStyle(child.path);
            const mtime = heatmapData.get(child.path) || 0;
            const color = ColorResolver.resolveColor(
                child.path,
                child.name,
                false,
                depth,
                validFolderIndex,
                (depth === 0 ? validFolderIndex : rootIndex),
                customStyle,
                inheritedStyle,
                passedColor,
                this.settings.colorMode,
                cycleOff,
                currentPalette,
                mtime,
                "",
                false,
                false,
                "hierarchy",
                context.now
            );

            if ((this.settings.tagSyncEnabled || this.settings.tagPaneSyncEnabled !== false) && this.settings.tagSyncMatchFolders && child.name) {
                const cleanTagName = child.name.trim().replace(/^#+/, '').replace(/\s+/g, '-').toLowerCase();
                if (cleanTagName) {
                    this._folderColorsForTags.set(cleanTagName, color.hex);
                }
            }

            const safePath = this.getSafeEscape(child.path);
            const op = ColorResolver.resolveOpacity(
                false,
                depth,
                customStyle,
                inheritedStyle,
                undefined,
                this.settings.rootOpacity,
                this.settings.subfolderOpacity,
                this.settings.rootStyle,
                false,
                false,
                isDark
            );

            const adjustedOp = Math.max(0, op - cumulativeTintOp);

            // Emit children container tint here, using this child's OWN resolved color
            // (ensures People's children get yellow tint, not Dots' green tint)
            const minOp = depth === 0 ? 0.12 : 0.05;
            const finalTintOp = Math.max(tintOp, minOp);
            const bgTint = outlineOnly ? "transparent" : `rgba(${color.rgb}, ${finalTintOp})`;

            grouper.add(`
                background-color: ${bgTint} !important;
                border-left: ${folderThick}px solid rgba(${color.rgb}, 0.25) !important;
                border-bottom: ${folderThick}px solid rgba(${color.rgb}, 0.25) !important;
                border-radius: 4px !important;
                border-bottom-left-radius: 8px !important;
                padding-bottom: 4px !important;
                margin-bottom: 4px !important;
                overflow: visible !important;
            `, [
                `body .nav-files-container .nav-folder-title[data-path="${safePath}"] + .nav-folder-children`,
                `body .nav-files-container .tree-item-self[data-path="${safePath}"] + .tree-item-children`
            ], `folderBgTint_${color.hex}_${finalTintOp}_${outlineOnly}_${folderThick}`);

            const isAiFolderIcon = !!(customStyle?.iconSource === 'embedding' || (typeof customStyle?.iconSource === 'string' && customStyle.iconSource.startsWith('ai')));
            const rawFolderIcon = (customStyle?.iconId && this.isValidIconStr(customStyle.iconId)) ? customStyle.iconId : null;
            const rawInheritedFolderIcon = (inheritedStyle?.iconId && this.isValidIconStr(inheritedStyle.iconId)) ? inheritedStyle.iconId : null;

            let folderIconId = "";
            if (isAiFolderIcon) {
                if (this.settings.autoIcons) {
                    const autoData = this.plugin.iconManager.getAutoIconData(child.name, child.path, false);
                    const candidate = autoData ? this.resolveAutoIconCandidate(autoData) : "";
                    folderIconId = candidate || rawFolderIcon || rawInheritedFolderIcon || "";
                } else {
                    folderIconId = rawInheritedFolderIcon || "";
                }
            } else {
                let autoIcon = "";
                if (this.settings.autoIcons) {
                    const customUserRuleFolder = this.plugin.iconManager.getAutoIconData(child.name, child.path, false);
                    if (customUserRuleFolder) {
                        autoIcon = this.resolveAutoIconCandidate(customUserRuleFolder);
                    }
                }
                folderIconId = rawFolderIcon || rawInheritedFolderIcon || autoIcon || "";
            }
            const folderExpandedIconId = (customStyle?.expandedIconId && this.isValidIconStr(customStyle.expandedIconId)) ? customStyle.expandedIconId : ((inheritedStyle?.expandedIconId && this.isValidIconStr(inheritedStyle.expandedIconId)) ? inheritedStyle.expandedIconId : "");

            const isRainbowBgTransparent = depth === 0 && this.settings.rainbowRootText && this.settings.rainbowRootBgTransparent;
            const folderStyles = {
                b: outlineOnly || isRainbowBgTransparent ? "transparent" : (depth === 0 && this.settings.rootStyle === "solid" ? color.hex : `rgba(${color.rgb}, ${adjustedOp})`),
                t: ColorResolver.resolveTextColor(
                    false,
                    depth,
                    color.hex,
                    color.rgb,
                    customStyle,
                    inheritedStyle,
                    isDark,
                    context.brightnessAmount,
                    this.settings.rootStyle,
                    outlineOnly,
                    this.settings.colorText === 'all' || this.settings.colorText === 'folders' || this.settings.colorText === true || this.settings.colorText === undefined
                )
            };

            // Palette pairing: a palette color can carry its own text / icon color.
            // Per-folder (custom or inherited) colors still win.
            // A pair whose `auto` flag is true is ignored entirely, so the automatic
            // contrast picker in the settings table stays in charge of that color.
            const palettePair = context.activePairs.get(color.hex.toLowerCase());
            if (palettePair?.text && !customStyle?.textColor && !inheritedStyle?.textColor) {
                folderStyles.t = palettePair.text;
            }
            // Palette pairing: icon picker wins if set; otherwise falls back to the resolved folder color (color.hex)
            // so hierarchy/cycle/monochromatic icon colors remain active, with folderStyles.t as final fallback.
            const pairedIconColor = customStyle?.iconColor || inheritedStyle?.iconColor || palettePair?.icon || color.hex || folderStyles.t;
            const effFolderIconColor = pairedIconColor;

            const isBold = customStyle?.isBold !== undefined ? customStyle.isBold : (inheritedStyle?.isBold !== undefined ? inheritedStyle.isBold : true);
            const isItalic = customStyle?.isItalic !== undefined ? customStyle.isItalic : (inheritedStyle?.isItalic !== undefined ? inheritedStyle.isItalic : false);

            let textCss = `
                color: var(--cf-folder-color, ${folderStyles.t}) !important;
                font-weight: ${isBold ? (this.settings.folderTextWeight ?? 800) : 'normal'} !important;
                font-style: ${isItalic ? 'italic' : 'normal'} !important;
                ${extraTypographyCssFolders}
            `;

            const gradAngle = this.settings.rainbowGradientAngle ?? 90;

            const isRainbowActiveForFolder = this.settings.rainbowRootText && depth === 0 && !customStyle?.textColor && (this.settings.rootStyle !== 'solid' || isRainbowBgTransparent || outlineOnly);

            if (customStyle?.textGradient && customStyle?.textGradientEnd) {
                const startCol = customStyle.textColor || color.hex;
                const stops = RainbowManager.resolveCustomStops(startCol, customStyle.textGradientEnd, customStyle.rainbowBrightness, isDark);
                textCss = RainbowManager.buildGradientCss(stops, {
                    angle: gradAngle,
                    isDark,
                    isBold,
                    isItalic,
                    extraCss: extraTypographyCssFolders,
                    isTransparentBg: isRainbowBgTransparent,
                    outlineOnly
                });
            } else if (isRainbowActiveForFolder) {
                const stops = RainbowManager.resolveRootSpectrum(i, currentPalette, isDark);
                textCss = RainbowManager.buildGradientCss(stops, {
                    angle: gradAngle,
                    isDark,
                    isBold: true,
                    isItalic,
                    extraCss: extraTypographyCssFolders,
                    isTransparentBg: isRainbowBgTransparent,
                    outlineOnly
                });
            }

            const activeBg = (this.settings.useCustomActiveColor && this.settings.customActiveBg) ? this.settings.customActiveBg : `rgba(${color.rgb}, ${useGlass ? 0.14 : 0.12})`;
            const activeText = (this.settings.useCustomActiveColor && this.settings.customActiveText) ? this.settings.customActiveText : folderStyles.t;

            const folderBr = customStyle?.borderRadius !== undefined ? customStyle.borderRadius : (inheritedStyle?.borderRadius !== undefined ? inheritedStyle.borderRadius : (this.settings.folderBorderRadius ?? 6));

            grouper.add(`
                --cf-color: ${color.hex};
                --cf-color-rgb: ${color.rgb};
                --cf-icon-color: ${effFolderIconColor};
                --cf-animated-icon-size: calc(${folderIconW} * 1.15);
                --cf-colored: 1;
                --cf-bg-alpha: ${folderStyles.b === 'transparent' ? 0 : (folderStyles.b === color.hex ? 1 : adjustedOp)};
                background-color: var(--cf-folder-bg, ${folderStyles.b}) !important;
                --nav-item-background: var(--cf-folder-bg, ${folderStyles.b});
                --cf-selection-bg: rgba(${color.rgb}, ${Math.min(1.0, adjustedOp + 0.15)});
                opacity: 1.0 !important;
                border-radius: ${folderBr}px;
            `, [
                `body .nav-files-container .nav-folder-title[data-path="${safePath}"]:not(.nn-navitem)`,
                `body .nav-files-container .tree-item-self[data-path="${safePath}"]:not(.nn-navitem):not(.nn-file)`
            ], `folderRow_${color.hex}_${effFolderIconColor.replace(/\s+/g, '')}_${folderStyles.b}_${adjustedOp}_${folderBr}_${useGlass ? 1 : 0}`);

            grouper.addLazy(`activeParent_${bgTint}_${isDark ? 1 : 0}`, [
                `body .nav-files-container .nav-folder.cf-active-parent > .nav-folder-title[data-path="${safePath}"]`,
                `body .nav-files-container .tree-item.cf-active-parent > .tree-item-self[data-path="${safePath}"]`
            ], () => `
                background-color: var(--cf-active-color, ${bgTint}) !important;
                border-radius: 4px !important;
                ${isDark ? (`
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 2px 8px rgba(0,0,0,0.1) !important;
                `) : `
                    box-shadow: none !important;
                `}
            `);


            /* Notebook Navigator Folder Integration (Native-Bridge Architecture) */
            /* Only generated when notebookNavigatorSupport is explicitly enabled */
            if (NotebookNavigatorIntegration.isSupported(this.settings)) {
                const isEmoji = this.plugin.iconManager.isEmojiIcon(folderIconId);
                const iconSvg = !isEmoji && folderIconId ? this.plugin.iconManager.getIconSvg(folderIconId, true) : "";

                NotebookNavigatorIntegration.generateIntegratedStyles(
                    grouper,
                    child.path,
                    true,
                    color,
                    op,
                    folderStyles.t,
                    folderIconId,
                    pairedIconColor,
                    isEmoji,
                    iconSvg,
                    activeBg,
                    activeText,
                    isBold,
                    isItalic,
                    true,
                    useGlass,
                    tintOp,
                    baseThick,
                    this.settings.notebookNavigatorOutlineOnly,
                    false, /* useRadiantPath is now managed via :has(.is-active) statically */
                    context.nnIconW,
                    this.settings.activeGlow !== false
                );
            }

            const nnNavNameSel = NotebookNavigatorIntegration.getNavNameSelector();
            const nnSelectors = NotebookNavigatorIntegration.isSupported(this.settings)
                ? NotebookNavigatorIntegration.getScopedNavSelectors(child.path).map(s => `body ${s} ${nnNavNameSel}`)
                : [];

            grouper.add(textCss, [
                `.nav-folder-title[data-path="${safePath}"] .nav-folder-title-content`,
                `.tree-item-self[data-path="${safePath}"] .tree-item-inner`,
                ...nnSelectors
            ], `folderText_${customStyle?.textGradient || isRainbowActiveForFolder ? 'grad' : 'norm'}_${folderStyles.t}_${isBold}_${isItalic}`);

            // Tell the stylesheet when this folder carries hand-picked text/icon colors.
            // The auto-contrast rules stand down for that folder so they cannot fight the choice.
            const hasCustomText = !!(palettePair?.text || customStyle?.textColor || inheritedStyle?.textColor);
            const hasCustomIcon = !!(palettePair?.icon || customStyle?.iconColor || inheritedStyle?.iconColor);
            const customFlagCss = `
                --cf-custom-text: ${hasCustomText ? 1 : 0};
                --cf-custom-icon: ${hasCustomIcon ? 1 : 0};
            `;
            const customFlagSelectors = [
                `body .nav-files-container .nav-folder-title[data-path="${safePath}"]`,
                ...(NotebookNavigatorIntegration.isSupported(this.settings)
                    ? NotebookNavigatorIntegration.getScopedNavSelectors(child.path).map(s => `body ${s}`)
                    : [])
            ];
            grouper.add(customFlagCss, customFlagSelectors, `cfCustom_${hasCustomText ? 1 : 0}_${hasCustomIcon ? 1 : 0}`);

            const generateIconCss = (iconIdToUse: string, isExpandedState: boolean | null) => {
                const isCustomEmoji = this.plugin.iconManager.isEmojiIcon(iconIdToUse);

                const getSels = (expanded: boolean | null) => {
                    const baseNav = `.nav-folder`;
                    const baseTree = `.tree-item`;
                    
                    if (expanded === true) {
                        return [
                            `${baseNav}:not(.is-collapsed) > .nav-folder-title[data-path="${safePath}"]:not(.nn-navitem) .nav-folder-title-content::before`,
                            `${baseTree}:not(.is-collapsed) > .tree-item-self[data-path="${safePath}"]:not(.nn-file):not(.nn-navitem) .tree-item-inner::before`
                        ];
                    } else if (expanded === false) {
                        return [
                            `${baseNav}.is-collapsed > .nav-folder-title[data-path="${safePath}"]:not(.nn-navitem) .nav-folder-title-content::before`,
                            `${baseTree}.is-collapsed > .tree-item-self[data-path="${safePath}"]:not(.nn-file):not(.nn-navitem) .tree-item-inner::before`
                        ];
                    }
                    return [
                        `.nav-folder-title[data-path="${safePath}"]:not(.nn-navitem) .nav-folder-title-content::before`,
                        `.tree-item-self[data-path="${safePath}"]:not(.nn-file):not(.nn-navitem) .tree-item-inner::before`
                    ];
                };

                const sels = getSels(isExpandedState);

                const isAnimated = !!this.plugin.animatedIconService?.isAnimatedIcon(iconIdToUse);
                if (isAnimated) {
                    const animState = isExpandedState === true ? 'open' : (isExpandedState === false ? 'closed' : 'both');
                    this.plugin.animatedIconService?.registerActiveAnimatedTarget(child.path, iconIdToUse, animState);
                } else {
                    if (isCustomEmoji) {
                        grouper.add(`
                            content: "${iconIdToUse} " !important;
                            display: inline-flex !important;
                            align-items: center !important;
                            justify-content: center !important;
                            align-self: center !important;
                            flex-shrink: 0 !important;
                            margin-right: 4px !important;
                            background-color: transparent !important;
                            -webkit-mask-image: none !important;
                            mask-image: none !important;
                        `, sels, `icon_${iconIdToUse}_emoji_${folderIconW}`);
                    } else {
                        const maskUrl = this.plugin.iconManager.getMaskDataUri(iconIdToUse);
                        if (maskUrl) {
                            grouper.add(`
                                content: '' !important;
                                display: inline-flex !important;
                                align-self: center !important;
                                flex-shrink: 0 !important;
                                width: ${folderIconW} !important;
                                height: ${folderIconW} !important;
                                margin-right: 4px !important;
                                background-color: ${effFolderIconColor} !important;
                                -webkit-mask-image: ${maskUrl} !important;
                                mask-image: ${maskUrl} !important;
                                -webkit-mask-repeat: no-repeat !important;
                                mask-repeat: no-repeat !important;
                                -webkit-mask-position: center !important;
                                mask-position: center !important;
                                -webkit-mask-size: contain !important;
                                mask-size: contain !important;
                            `, sels, `icon_${iconIdToUse}_svg_${folderIconW}_${effFolderIconColor.replace(/\s+/g, '')}_${isExpandedState ? 'expanded' : 'collapsed'}`);
                        }
                    }
                }
            };

            const defaultClosed = this.settings.defaultClosedFolderIcon || "lucide-folder";
            const defaultOpen = this.settings.defaultOpenFolderIcon || "lucide-folder-open";

            let effClosedIconId = folderIconId;
            let effOpenIconId = folderExpandedIconId;

            if (!effClosedIconId && !effOpenIconId && autoIcons) {
                effClosedIconId = defaultClosed;
                effOpenIconId = defaultOpen;
            } else if (effClosedIconId && !effOpenIconId) {
                if (effClosedIconId === defaultClosed || effClosedIconId === "lucide-folder" || effClosedIconId === "folder") {
                    effClosedIconId = defaultClosed;
                    effOpenIconId = defaultOpen;
                } else {
                    let candidateOpen = effClosedIconId.replace(/folder/i, "folder-open");
                    if (candidateOpen === effClosedIconId) candidateOpen = effClosedIconId + "-open";
                    if (this.plugin.iconManager.getIconSvg(candidateOpen, true)) {
                        effOpenIconId = candidateOpen;
                    }
                }
            }

            if (effClosedIconId || effOpenIconId) {
                if (effClosedIconId && effOpenIconId) {
                    if (effClosedIconId === effOpenIconId) {
                        generateIconCss(effClosedIconId, null);
                    } else {
                        generateIconCss(effClosedIconId, false);
                        generateIconCss(effOpenIconId, true);
                    }
                } else if (effOpenIconId) {
                    generateIconCss(effOpenIconId, true);
                } else if (effClosedIconId) {
                    generateIconCss(effClosedIconId, null);
                }
            }

            const collapseSels = [
                `body .nav-files-container .nav-folder-title[data-path="${safePath}"] .nav-folder-collapse-indicator`,
                `body .nav-files-container .nav-folder-title[data-path="${safePath}"] .collapse-icon`,
                `body .nav-files-container .tree-item-self[data-path="${safePath}"] .tree-item-collapse-indicator`,
                `body .nav-files-container .tree-item-self[data-path="${safePath}"] .collapse-icon`,
                `body .nav-files-container .nav-folder-title[data-path="${safePath}"] .nav-folder-collapse-indicator svg`,
                `body .nav-files-container .nav-folder-title[data-path="${safePath}"] .collapse-icon svg`,
                `body .nav-files-container .tree-item-self[data-path="${safePath}"] .tree-item-collapse-indicator svg`,
                `body .nav-files-container .tree-item-self[data-path="${safePath}"] .collapse-icon svg`
            ];
            grouper.add(`
                color: ${effFolderIconColor} !important;
                stroke: currentColor !important;
                opacity: 0.85 !important;
            `, collapseSels, `collapseIcon_${effFolderIconColor.replace(/\s+/g, '')}`);

            if (this.settings.showItemCounters) {
                const counts = countItems(child, this.plugin);
                const totalWidth = 110; // increased to 110 to allow 4 digits for both folders and files

                const svgOpen = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" viewBox="0 0 ${totalWidth} 20" preserveAspectRatio="xMidYMid meet"><g stroke="${color.hex}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(0, 3) scale(0.65)"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2"/></g><text x="21" y="10.5" dominant-baseline="central" fill="${color.hex}" font-family="sans-serif" font-size="11" font-weight="900">${counts.folders}</text><g stroke="${color.hex}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(52, 3) scale(0.65)"><path d="M15.5 2H8.6c-.4 0-.8.2-1.1.5-.3.3-.5.7-.5 1.1v12.8c0 .4.2.8.5 1.1.3.3.7.5 1.1.5h9.8c.4 0 .8-.2 1.1-.5.3-.3.5-.7.5-1.1V7.5L15.5 2z"/><path d="M15 2v5h5"/><path d="M2 17.6V7.1c0-.4.2-.8.5-1.1.3-.3.7-.5 1.1-.5h3.3"/><path d="M13 22H3.6c-.4 0-.8-.2-1.1-.5-.3-.3-.5-.7-.5-1.1V10"/></g><text x="70" y="10.5" dominant-baseline="central" fill="${color.hex}" font-family="sans-serif" font-size="11" font-weight="900">${counts.files}</text></svg>`;
                const combinedIconUrl = `url("data:image/svg+xml,${encodeURIComponent(svgOpen)}")`;

                grouper.addRaw(`
                    body .nav-folder-title[data-path="${safePath}"]::after,
                    body .tree-item-self[data-path="${safePath}"]::after {
                        content: "" !important;
                        background-image: ${combinedIconUrl} !important;
                        background-repeat: no-repeat !important;
                        background-position: center right !important;
                        display: inline-flex !important;
                        align-items: center !important;
                        vertical-align: middle !important;
                        width: ${totalWidth}px !important;
                        min-width: ${totalWidth}px !important;
                        height: 20px !important;
                        margin-left: auto !important;
                        margin-right: 4px !important;
                        flex-shrink: 0 !important;
                        pointer-events: none !important;
                        opacity: 0.8 !important;
                    }
                `);
            }

            // Pass customStyle into the next level if applyToSubfolders OR applyToFiles is set.
            // - applyToSubfolders: files AND sub-folders in child will inherit
            // - applyToFiles only: files in the IMMEDIATE child folder inherit, but sub-subfolders do NOT (handled below)
            const nextInherited = customStyle?.applyToSubfolders
                ? customStyle
                : (customStyle?.applyToFiles
                    ? { ...customStyle, applyToSubfolders: false }
                    : (inheritedStyle?.applyToSubfolders ? inheritedStyle : null));
            await this.traverse(child, depth + 1, validFolderIndex, (depth === 0 ? validFolderIndex : rootIndex), color, nextInherited, context, grouper, cumulativeTintOp, yieldState);
            validFolderIndex++;
        }
    }

    async generateCss(): Promise<string> {
        ColorResolver.clearCache();
        this._folderColorsForTags.clear();
        this.plugin.animatedIconService?.clearRegisteredAnimatedTargets();
        const context = this.prepareContext();
        if (!context) return "";

        const root = this.app.vault.getRoot();
        const grouper = new CssGrouper();
        const yieldState = { lastYield: performance.now() };

        await this.traverse(root, 0, 0, 0, null, null, context, grouper, 0, yieldState);

        const rawRules: string[] = [];

        const baseKey = `${this.settings.showCollapseIndicator !== false}|${this.settings.spacedTextMode}`;
        if (!this._cachedGlobalBaseCss || this._cachedGlobalBaseCss.key !== baseKey) {
            this._cachedGlobalBaseCss = { key: baseKey, css: generateGlobalBaseCss(this.settings) };
        }
        rawRules.push(this._cachedGlobalBaseCss.css);

        const baseThick = this.settings.pathLineThickness ?? 2.0;

        const customColorsCount = this.plugin.customFolderColorsMap?.size ?? Object.keys(this.settings.customFolderColors).length;
        const dividerKey = `${this.settings.showFileDivider}|${this.settings.dividerSpacing}|${customColorsCount}`;
        if (!this._cachedDividerCss || this._cachedDividerCss.key !== dividerKey) {
            this._cachedDividerCss = { key: dividerKey, css: generateDividerCss(this.settings) };
        }
        rawRules.push(this._cachedDividerCss.css);

        // Support for styling the vault root in Notebook Navigator
        const rootStyle = this.getStyle(root.path) || this.getStyle("/");
        if (rootStyle && this.settings.notebookNavigatorSupport) {
            const palette = this.settings.palette ? PALETTES[this.settings.palette] || Object.values(PALETTES)[0] : Object.values(PALETTES)[0];
            const rObj = rootStyle.hex ? hexToRgbObj(rootStyle.hex) : null;
            const rootColor = rObj ? { rgb: `${rObj.r},${rObj.g},${rObj.b}`, hex: rootStyle.hex } : palette[0];
            const activeBg = (this.settings.useCustomActiveColor && this.settings.customActiveBg) ? this.settings.customActiveBg : `rgba(${rootColor.rgb}, 0.14)`;
            const activeText = (this.settings.useCustomActiveColor && this.settings.customActiveText) ? this.settings.customActiveText : (rootStyle.textColor || rootColor.hex);
            const rootIconId = rootStyle.iconId || "";

            const isEmoji = this.plugin.iconManager.isEmojiIcon(rootIconId);
            const iconSvg = !isEmoji && rootIconId ? this.plugin.iconManager.getIconSvg(rootIconId, true) : "";

            NotebookNavigatorIntegration.generateIntegratedStyles(
                grouper,
                root.path,
                true,
                rootColor,
                rootStyle.opacity ?? 0.8,
                rootStyle.textColor || rootColor.hex,
                rootIconId,
                rootStyle.iconColor || null,
                isEmoji,
                iconSvg,
                activeBg,
                activeText,
                !!rootStyle.isBold,
                !!rootStyle.isItalic,
                true,
                this.settings.glassmorphism,
                0,
                baseThick,
                this.settings.notebookNavigatorOutlineOnly,
                true,
                context.nnIconW,
                this.settings.activeGlow !== false
            );
            // Also handle potential empty path/slash variants
            if (root.path !== "/") {
                NotebookNavigatorIntegration.generateIntegratedStyles(
                    grouper,
                    "/",
                    true,
                    rootColor,
                    rootStyle.opacity ?? 0.8,
                    rootStyle.textColor || rootColor.hex,
                    rootIconId,
                    rootStyle.iconColor || null,
                    isEmoji,
                    iconSvg,
                    activeBg,
                    activeText,
                    !!rootStyle.isBold,
                    !!rootStyle.isItalic,
                    true,
                    this.settings.glassmorphism,
                    0,
                    baseThick,
                    this.settings.notebookNavigatorOutlineOnly,
                    true,
                    context.nnIconW,
                    this.settings.activeGlow !== false
                );
            }
        }

        const stealthKey = `${this.settings.notebookNavigatorSupport}|${customColorsCount}`;
        if (!this._cachedStealthCss || this._cachedStealthCss.key !== stealthKey) {
            this._cachedStealthCss = { key: stealthKey, css: generateStealthCss(this.settings) };
        }
        rawRules.push(this._cachedStealthCss.css);
        rawRules.push(TagColorSync.generateCss(this.plugin, context, this._folderColorsForTags));
        rawRules.push(OutlineSync.generateCss(this.plugin, context));

        rawRules.push(grouper.build());

        return rawRules.join('\n');
    }


}
