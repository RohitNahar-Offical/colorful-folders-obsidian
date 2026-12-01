import * as obsidian from 'obsidian';
import { EffectiveStyle, FolderStyle, IColorfulFoldersPlugin } from '../common/types';
import { ColorResolver, getCurrentPalette, isDarkMode } from './ColorResolver';
import { anyToHex, hexToRgbObj, parseCustomPalette, normalizeVaultPath } from '../common/utils';


const NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function parsePathSegmentsInfo(path: string): { depth: number; firstSegment: string } {
    let count = 0;
    let firstStart = -1;
    let firstEnd = -1;
    let inSeg = false;
    for (let i = 0; i < path.length; i++) {
        if (path.charCodeAt(i) === 47 /* '/' */) {
            if (inSeg) {
                if (firstEnd === -1) firstEnd = i;
                inSeg = false;
            }
        } else if (!inSeg) {
            inSeg = true;
            if (firstStart === -1) firstStart = i;
            count++;
        }
    }
    if (inSeg && firstEnd === -1) firstEnd = path.length;
    const firstSegment = firstStart !== -1 ? path.slice(firstStart, firstEnd) : "";
    return { depth: count - 1, firstSegment };
}

export class StyleResolver {
    public static getStyle(plugin: IColorfulFoldersPlugin, path: string): FolderStyle | null {
        if (!path) return null;
        if (plugin?.customFolderColorsMap) {
            if (plugin.customFolderColorsMap.size === 0) return null;
            const mapStyle = plugin.customFolderColorsMap.get(path);
            if (mapStyle !== undefined) {
                return typeof mapStyle === "string" ? { hex: mapStyle } : mapStyle;
            }
            const normPath = normalizeVaultPath(path);
            if (normPath !== path) {
                const normStyle = plugin.customFolderColorsMap.get(normPath);
                if (normStyle !== undefined) {
                    return typeof normStyle === "string" ? { hex: normStyle } : normStyle;
                }
            }
            return null;
        }
        const normPath = normalizeVaultPath(path);
        const style = plugin.settings.customFolderColors[normPath] || plugin.settings.customFolderColors[path];
        if (!style) return null;
        if (typeof style === "string") return { hex: style };
        return style;
    }

    public static getEffectiveStyle(target: obsidian.TAbstractFile, plugin: IColorfulFoldersPlugin): EffectiveStyle {
        try {
            const isDark = isDarkMode();
            const brightnessAmount =
                (isDark
                    ? plugin.settings.darkModeBrightness
                    : plugin.settings.lightModeBrightness) / 100;
            const cycleOff = plugin.settings.cycleOffset || 0;

            if (!plugin.activePaletteCache) {
                plugin.activePaletteCache = getCurrentPalette(plugin.settings, null, "");
            }
            const palette = plugin.activePaletteCache.palette;

            const isFile = target instanceof obsidian.TFile;
            const path = target.path;

            const getStyle = (p: string) => StyleResolver.getStyle(plugin, p);

            let customStyle = getStyle(path);

            let inheritedStyle: FolderStyle | null = null;
            let parent = target.parent;
            while (parent && !parent.isRoot()) {
                const pStyle = getStyle(parent.path);
                if (pStyle) {
                    const flag = isFile ? pStyle.applyToFiles : pStyle.applyToSubfolders;
                    if (flag === false) {
                        break; // Closer ancestor explicitly disabled subfolder/file inheritance
                    }
                    if (flag === true) {
                        inheritedStyle = pStyle;
                        break;
                    }
                }
                parent = parent.parent;
            }

            const { depth, firstSegment } = parsePathSegmentsInfo(path);

            if (!plugin.parsedExclusionList) {
                plugin.parsedExclusionList = new Set(
                    (plugin.settings.exclusionList || "")
                        .toLowerCase()
                        .split(",")
                        .map((s) => s.trim())
                        .filter((s) => s.length > 0)
                );
            }
            const excludeFolders = plugin.parsedExclusionList;

            const parentFolder = target.parent;
            let validIndex = 0;
            if (parentFolder) {
                const getFolderIndex = (folder: obsidian.TFolder): number => {
                    if (!folder.parent) return 0;
                    if (!plugin.folderSortCache) plugin.folderSortCache = new Map();
                    const cachedIdx = plugin.folderSortCache.get(folder.path);
                    if (cachedIdx !== undefined) return cachedIdx;
                    
                    const siblings: obsidian.TFolder[] = [];
                    const children = folder.parent.children;
                    for (let i = 0; i < children.length; i++) {
                        const c = children[i];
                        if (c instanceof obsidian.TFolder && !c.name.startsWith('.') && !excludeFolders.has(c.name.toLowerCase())) {
                            siblings.push(c);
                        }
                    }
                    siblings.sort((a, b) => NAME_COLLATOR.compare(a.name, b.name));
                    
                    for (let idx = 0; idx < siblings.length; idx++) {
                        plugin.folderSortCache.set(siblings[idx].path, idx);
                    }
                    return plugin.folderSortCache.get(folder.path) || 0;
                };
                
                validIndex = getFolderIndex(isFile ? parentFolder : target as obsidian.TFolder);
            }

            let rootIndex = 0;
            if (depth > 0) {
                const rootFolder = plugin.app.vault.getRoot();
                const rootSegment = firstSegment;
                
                if (!plugin.rootSortCache) plugin.rootSortCache = new Map();
                const cachedRoot = plugin.rootSortCache.get(rootSegment);
                if (cachedRoot !== undefined) {
                    rootIndex = cachedRoot;
                } else {
                    const rootSiblings: obsidian.TFolder[] = [];
                    const rootChildren = rootFolder.children;
                    for (let i = 0; i < rootChildren.length; i++) {
                        const c = rootChildren[i];
                        if (c instanceof obsidian.TFolder && !c.name.startsWith('.') && !excludeFolders.has(c.name.toLowerCase())) {
                            rootSiblings.push(c);
                        }
                    }
                    rootSiblings.sort((a, b) => NAME_COLLATOR.compare(a.name, b.name));
                        
                    for (let idx = 0; idx < rootSiblings.length; idx++) {
                        const s = rootSiblings[idx];
                        plugin.rootSortCache.set(s.name, idx);
                        plugin.rootSortCache.set(s.path, idx);
                    }
                    rootIndex = plugin.rootSortCache.get(rootSegment) ?? plugin.rootSortCache.get(rootFolder.path + '/' + rootSegment) ?? 0;
                }
            }

            const heatmapCache = plugin.heatmapCache || new Map<string, number>();
            const heatmapMtime = target instanceof obsidian.TFile ? target.stat.mtime : (heatmapCache.get(path) || 0);

            const isNNActive =
                plugin.settings.notebookNavigatorSupport &&
                plugin.settings.notebookNavigatorFileBackground;

            const parentFolderForFile = isFile ? parentFolder : null;
            let passedColor: { rgb: string; hex: string } | null = null;
            if (inheritedStyle?.hex) {
                const cp = parseCustomPalette(inheritedStyle.hex);
                if (cp) {
                    passedColor = cp[0];
                } else {
                    const rgb = hexToRgbObj(inheritedStyle.hex);
                    passedColor = rgb ? { rgb: `${rgb.r}, ${rgb.g}, ${rgb.b}`, hex: inheritedStyle.hex } : null;
                }
            } else if (isFile && parentFolderForFile && !parentFolderForFile.isRoot()) {
                const parentStyle = getStyle(parentFolderForFile.path);
                if (parentStyle?.hex) {
                    const cp = parseCustomPalette(parentStyle.hex);
                    if (cp) {
                        passedColor = cp[0];
                    } else {
                        const rgb = hexToRgbObj(parentStyle.hex);
                        passedColor = rgb ? { rgb: `${rgb.r}, ${rgb.g}, ${rgb.b}`, hex: parentStyle.hex } : null;
                    }
                }
            }

            const autoColorFiles = plugin.settings.outlineOnly ? false : plugin.settings.autoColorFiles;
            const color = ColorResolver.resolveColor(
                path,
                target.name,
                isFile,
                depth,
                validIndex,
                rootIndex,
                customStyle,
                inheritedStyle,
                passedColor,
                plugin.settings.colorMode,
                cycleOff,
                palette,
                heatmapMtime,
                plugin.settings.globalBackgroundColor || "",
                autoColorFiles,
                isNNActive,
                plugin.settings.fileColorMode
            );

            const op = ColorResolver.resolveOpacity(
                isFile,
                depth,
                customStyle,
                inheritedStyle,
                plugin.settings.fileBackgroundOpacity,
                plugin.settings.rootOpacity,
                plugin.settings.subfolderOpacity,
                plugin.settings.rootStyle,
                autoColorFiles,
                isNNActive,
                isDark
            );

            const effText = ColorResolver.resolveTextColor(
                isFile,
                depth,
                color.hex,
                color.rgb,
                customStyle,
                inheritedStyle,
                isDark,
                brightnessAmount,
                plugin.settings.rootStyle,
                plugin.settings.outlineOnly,
                (isFile ? (inheritedStyle?.applyToFiles || plugin.settings.autoColorFiles || !!plugin.settings.globalBackgroundColor || isNNActive) : true) || passedColor !== null
            );

            const effIconColor =
                customStyle?.iconColor ??
                inheritedStyle?.iconColor ??
                color.hex;

            const isAiIcon = !!(customStyle?.iconSource === 'embedding' || (typeof customStyle?.iconSource === 'string' && customStyle.iconSource.startsWith('ai')));
            let iconId = "";
            if (customStyle?.iconId && (!isAiIcon || plugin.settings.autoIcons)) {
                iconId = customStyle.iconId;
            } else if (plugin.settings.autoIcons) {
                const autoIcon = plugin.iconManager.getAutoIconData(target.name, target.path, isFile);
                if (autoIcon) {
                    const lucideId = autoIcon.lucide;
                    const isCustom = lucideId.includes('-') && !lucideId.startsWith('lucide-');
                    const hasCustom = !!plugin.getCustomIcon(lucideId);
                    if (isCustom && !hasCustom) {
                        iconId = autoIcon.emoji;
                    } else {
                        iconId = plugin.settings.wideAutoIcons ? autoIcon.lucide : autoIcon.emoji;
                    }
                }
            }

            return {
                hex: anyToHex(color.hex),
                textColor: effText ? anyToHex(effText) : "",
                iconColor: anyToHex(effIconColor || color.hex),
                iconId: iconId,
                expandedIconId: customStyle?.expandedIconId || "",
                opacity: op,
                isBold:
                    customStyle?.isBold !== undefined
                        ? !!customStyle.isBold
                        : inheritedStyle?.isBold !== undefined
                            ? !!inheritedStyle.isBold
                            : !isFile,
                isItalic:
                    customStyle?.isItalic !== undefined
                        ? !!customStyle.isItalic
                        : inheritedStyle?.isItalic !== undefined
                            ? !!inheritedStyle.isItalic
                            : false,
                applyToSubfolders: !!customStyle?.applyToSubfolders,
                applyToFiles: !!customStyle?.applyToFiles,
            };
        } catch (e) {
            console.error("Colorful Folders: Failed to resolve getEffectiveStyle", e as Error);
            return {
                hex: "#ffffff",
                textColor: "#000000",
                iconColor: "#000000",
                iconId: "",
                expandedIconId: "",
                opacity: 1,
                isBold: true,
                isItalic: false,
                applyToSubfolders: false,
                applyToFiles: false,
            };
        }
    }
}
