import { App, MenuItem, Menu, EventRef, Debouncer } from 'obsidian';
import { DOMObserverService } from '../services/DOMObserverService';
import type { IconManager } from '../core/IconManager';
import type { AIIconClassifier } from '../integrations/AIIconClassifier';
import type { LRUCache } from './LRUCache';

export interface FolderStyle {
    hex?: string;
    textColor?: string;
    iconColor?: string;
    iconId?: string;
    icon?: string;
    expandedIconId?: string;
    activeIconId?: string;
    opacity?: number;
    isBold?: boolean;
    isItalic?: boolean;
    applyToSubfolders?: boolean;
    applyToFiles?: boolean;
    dividerText?: string;
    dividerColor?: string;
    dividerAlignment?: string;
    dividerLineStyle?: string;
    dividerIcon?: string;
    dividerIconColor?: string;
    dividerUpper?: boolean;
    dividerGlass?: boolean;
    dividerIconPosition?: 'left' | 'right' | 'both';
    dividerPillMode?: 'global' | 'on' | 'off';
    dividerDescription?: string;
    dividerPillColor?: string;
    dividerLinePaddingLeft?: number;
    dividerLinePaddingRight?: number;
    dividerThickness?: number;
    hasDivider?: boolean;
    isHidden?: boolean;
    textGradient?: boolean;
    textGradientEnd?: string;
    rainbowBrightness?: number;
    borderRadius?: number;
    aiHash?: string;
    aiMtime?: number;
    iconSource?: 'ai' | 'ai-ollama' | 'ai-custom' | 'embedding' | 'manual' | 'auto' | (string & {});
}

export type AutoIconsTagMode = 'off' | 'fallback' | 'override';

export interface ColorfulFoldersSettings {
    paletteLight: string;
    paletteDark: string;
    palette?: string;
    customPalette: string;
    /** Text/icon color paired with each palette color, keyed by lowercase hex. `auto` defaults true; set false to pin text/icon by hand. */
    palettePairs?: Record<string, { text?: string; icon?: string; auto?: boolean }>;
    /** Heatmap age limits in days for short palettes (color 1 = up to the first value, ..., last color = older). */
    heatmapDays?: number[];
    /** Notebook Navigator row accent border width in px; -1 = automatic (path line thickness). */
    nnRowBorder?: number;
    /** Master switch for automatic text/icon contrast. Publishes the `cf-folder-auto` class on <body>. */
    cfAutoContrast?: boolean;
    /** How far auto contrast moves each color, in palette steps (0.1 lightness each). Default 3. */
    cfAutoSteps?: number;
    /** On: a shift that runs past the end becomes pure white or pure black. Off: it stops just short and keeps a tint. */
    cfAutoSnap?: boolean;
    /** With snap on, a shifted color within this many percent of white or black goes all the way. 0 = only when it runs past the end. */
    cfAutoTolerance?: number;
    /** Gap below and beside each colored row in Notebook Navigator, px. */
    rowSpacing?: number;
    /** Font weight of colored folder names (400 regular ... 900). */
    folderTextWeight?: number;
    colorMode: string;
    exclusionList: string;
    outlineOnly: boolean;
    activeGlow: boolean;
    rootStyle: string;
    rootOpacity: number;
    subfolderOpacity: number;
    tintOpacity: number;
    customFolderColors: Record<string, FolderStyle | string>;
    presets: Record<string, FolderStyle>;
    recentlyUsedIcons?: string[];
    glassmorphism: boolean;

    autoIcons: boolean;
    autoIconsTagMode?: AutoIconsTagMode;
    iconPackPriorityOrder?: string[];
    autoIconVariety: boolean;
    varietySeed: number;
    wideAutoIcons: boolean;
    rainbowRootText: boolean;
    rainbowRootBgTransparent: boolean;
    rainbowGradientAngle?: number;
    autoColorFiles: boolean;
    fileColorMode: string;
    colorText?: string | boolean;
    showItemCounters: boolean;
    rootTintOpacity: number;
    lightModeBrightness: number;
    darkModeBrightness: number;
    customIconRules: string;
    iconDebugMode: boolean;
    notebookNavigatorSupport: boolean;
    notebookNavigatorFileBackground: boolean;
    iconScale: number;
    notebookNavigatorIconScale: number;
    graphColorSync: boolean;
    customIcons: Record<string, string>;
    showFileDivider: boolean;
    fileDividerText: string;
    dividerThickness: number;
    dividerSpacing: number;
    dividerLineStyle: string;
    separatorColor: string;
    dividerPillMode: boolean;
    dividerIconPosition: string;
    cycleOffset: number;
    fileBackgroundOpacity: number;
    notebookNavigatorOutlineOnly: boolean;
    vaultPassword?: string;
    vaultPasswordHash?: string;
    isVaultLocked?: boolean;
    showHiddenItems: boolean;
    showRibbonIcon: boolean;
    lastVersion: string;
    globalBackgroundColor: string;
    dividerLinePadding: number;
    dividerLinePaddingLeft?: number;
    dividerLinePaddingRight?: number;
    dividerPillColor: string;
    useCustomActiveColor: boolean;
    customActiveBg: string;
    customActiveText: string;
    pathLineThickness: number;
    wrapMetadata?: boolean;
    tagSyncEnabled: boolean;
    tagSyncMatchFolders: boolean;
    tagSyncRules: string;
    tagPaneSyncEnabled?: boolean;
    outlineSyncEnabled?: boolean;
    noteHeadingsSyncEnabled?: boolean;
    spacedTextMode: string;
    indentSubfolderPills: boolean;
    folderSpacing: boolean;
    defaultClosedFolderIcon: string;
    defaultOpenFolderIcon: string;
    showCollapseIndicator: boolean;
    folderBorderRadius: number;
    enableStaircaseHack: boolean;
    heatmapData?: Record<string, number>;

    animationSpeed: number;
    animatedIconPlaybackMode?: AnimatedIconPlaybackMode;

    aiProvider: 'ollama' | 'custom';
    aiApiKey: string;
    aiCustomEndpoint: string;
    aiOllamaEndpoint: string;
    aiModelName: string;
    aiIncludeFiles?: boolean;
    aiSkipUnchanged?: boolean;
    aiIncludeContentContext?: boolean;
    aiKeyConfirmed?: boolean;

    embeddingEngine?: 'builtin' | 'custom';
    embeddingCustomModel?: string;
    embeddingCustomEndpoint?: string;
    embeddingDimensions?: number;
    embeddingQuantization?: 'float32' | 'int8' | 'bit';
    embeddingTimeoutMs?: number;
    embeddingMatryoshkaModels?: string[];
    embeddingPrefixTemplate?: string;
    embeddingQueryPrefix?: string;
    embeddingAnchorPrefix?: string;
    embeddingMinConfidence?: number;
    embeddingMarginThreshold?: number;
}


export type AnimatedIconPlaybackMode = 'continuous' | 'play-once-on-scroll';

export interface IconAnimationSettings {
    animationSpeed: number; // 0.5 (Slow), 1 (Normal), 1.5 (Fast), 2 (Snappy)
    animatedIconPlaybackMode?: AnimatedIconPlaybackMode;
}

export const DEFAULT_ANIMATION_SETTINGS: IconAnimationSettings = {
    animationSpeed: 0.5,
    animatedIconPlaybackMode: 'play-once-on-scroll',
};

export interface AutoIconData {
    tier?: number;
    rex: RegExp;
    emoji: string;
    lucide: string;
    priority: number;
    isCustom?: boolean;
    emojis?: string[];
    lucides?: string[];
    packSource?: string;
    /** Scope restriction set by the user's custom rule (default: 'all'). */
    targetScope?: 'all' | 'folders' | 'files';
}

export interface EffectiveStyle {
    hex: string;
    textColor: string;
    iconColor: string;
    iconId: string;
    icon?: string;
    expandedIconId: string;
    opacity: number;
    isBold: boolean;
    isItalic: boolean;
    applyToSubfolders: boolean;
    applyToFiles: boolean;
}

export interface ColorPickerOpts {
    showAlpha?: boolean;
    initialAlpha?: number;
    skipInitialChange?: boolean;
}

export interface IColorfulFoldersPlugin {
    app: App;
    settings: ColorfulFoldersSettings;
    heatmapCache: Map<string, number> | null;
    folderCountCache: Map<string, { files: number, folders: number }> | null;
    iconCache: LRUCache<string, string>;
    folderSortCache?: Map<string, number> | null;
    rootSortCache?: Map<string, number> | null;
    parsedExclusionList?: Set<string> | null;
    activePaletteCache?: { palette: { rgb: string; hex: string }[] } | null;
    iconManager: IconManager;
    aiIconClassifier: AIIconClassifier;
    embeddingModel?: import('../integrations/embedingmodel').EmbeddingModel;
    customFolderColorsMap: Map<string, FolderStyle>;
    syncCustomFolderColorsMap(): void;
    isSyncingDividers: boolean;
    isDragging: boolean;
    _dividerTimeout?: number | null;
    saveSettings(): Promise<void>;
    registerCustomIcons(): void;
    cleanUnusedStyles(): Promise<void>;
    refreshRibbon(): void;
    getIconsDirPath(): string;
    localFileSystemIcons?: Record<string, string | null>;
    localCustomIcons: Record<string, string>;
    userCustomIcons: Record<string, string>;
    addCustomIcon(id: string, svg: string): void;
    removeCustomIcon(id: string): void;
    getCustomIcon(id: string): string | undefined;
    getCustomIconsMap(): Record<string, string>;
    loadLocalIcons(): Promise<void>;
    loadLocalCustomIcons(): Promise<void>;
    isLocalCustomIconsLoaded(): boolean;
    saveLocalCustomIcons(): Promise<void>;
    removePackIcons(prefix: string): Promise<number>;
    clearAllIconPacksAndCustomIcons(): Promise<void>;
    hardReset(): Promise<void>;
    dividerManager: {
        syncDividers(): void;
        clean(): void;
        hasAnyDividers(): boolean;
    };
    styleGenerator: { generateCss(): Promise<string>; resolveAutoIconCandidate?(data: AutoIconData | null): string };
    domObserverService: DOMObserverService;
    animatedIconService: import('../services/AnimatedIconService').AnimatedIconService;
    adoptedStyleSheetService?: import('../services/AdoptedStyleSheetService').AdoptedStyleSheetService;
    getAllExplorerContainers(): HTMLElement[];
    invalidateExplorerContainersCache(): void;
    getOpenDocuments(): Document[];
    getStyle(path: string): FolderStyle | null;
    getActivePalette(isDark?: boolean): { rgb: string; hex: string }[];
    processDividers(): void;
    generateStyles(): Promise<void>;
    autoDownloadPack(url: string, prefix: string, skipRefresh?: boolean): Promise<number>;
    initStaircaseStyleStripper(): void;
    generateStylesDebounced: Debouncer<[], void>;
    refreshIconsDebounced?: Debouncer<[], void>;

    registerEvent(event: EventRef): void;
    cachedDocuments: Set<Document>;
    _abortStartupRender: boolean;
    _isUnloading?: boolean;
    isSelfSavingSettings?: boolean;
    lastSavedSettingsJson?: string;
    lastGeneratedCss?: string;
}

declare global {
    interface HTMLElement {
        setCssStyles(styles: Partial<CSSStyleDeclaration> | Record<string, string | number>): void;
    }
}

export interface StyleContext {
    currentPalette: { rgb: string, hex: string }[];
    isDark: boolean;
    brightnessAmount: number;
    heatmapData: Map<string, number>;
    excludeFolders: Set<string>;
    effFileIconW: string;
    folderIconW: string;
    nnIconW: string;
    now: number;
    activePairs: Map<string, { text?: string; icon?: string }>;
}
export interface MenuItemWithSubmenu extends MenuItem {
    setSubmenu(): Menu;
}
