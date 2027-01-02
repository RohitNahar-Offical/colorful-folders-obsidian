# 📖 The Ultimate Colorful Folders Codebase & Architecture Guide

Welcome to the comprehensive technical documentation for **Colorful Folders**. This document explains **how the plugin works under the hood**, how data flows from storage to rendering, and provides a detailed breakdown of all **63 TypeScript source files** across the 6 core architectural subsystems.

---

## 🏗️ 1. Architecture Overview & High-Level Execution Flow

Colorful Folders operates on a **Zero-DOM Adopted Stylesheet Engine**. Instead of injecting physical HTML wrapper elements into Obsidian's File Explorer tree (which triggers observer race conditions with other plugins), it targets Obsidian's native `data-path` dataset attributes and injects flat CSS rules into programmatic `CSSStyleSheet` instances attached to `document.adoptedStyleSheets`.

```mermaid
graph TD
    A[Obsidian Load / User Mutation] --> B[Plugin Lifecycle Service PluginLifecycleService]
    B --> C[Native Selector Matching BaseCssGenerator / StyleGenerator]
    C --> D[Debounced Style Generator main.generateStyles]
    D --> E[Context Preparation StyleGenerator.prepareContext]
    E --> F[Recursive Vault Traversal StyleGenerator.traverse]
    F --> G1[Style & Inheritance Resolution StyleResolver]
    F --> G2[Mathematical Color & Opacity Math ColorResolver]
    F --> G3[5-Tier Icon Engine Resolution IconManager / IconRepository]
    G1 --> H[CSS Selector Compaction CssGrouper]
    G2 --> H
    G3 --> H
    H --> I[Programmatic Adopted Stylesheet Injection AdoptedStyleSheetService]
    I --> J[Browser Native C++ CSS Engine Reflow on all windows]
```

---

## 📂 2. Comprehensive Subsystem & File Reference (63 TypeScript Files)

### 2.1 Core Subsystem (`src/core/`)

This directory contains the primary rendering engine, styling resolution math, icon matching, section divider logic, and CSS rule compaction.

| File | Purpose & Responsibilities | Key Functions / Methods |
| :--- | :--- | :--- |
| [StyleGenerator.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/StyleGenerator.ts) | Master styling orchestrator. Recursively traverses the vault file tree (`traverse()`), compiles execution context (`prepareContext()`), resolves item colors/icons, and builds compacted CSS strings. | `traverse()`, `prepareContext()`, `generateCss()`, `isValidIconStr()` |
| [StyleResolver.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/StyleResolver.ts) | Determines effective styles for notes and folders, evaluating user overrides, subfolder inheritance, and file cascading. Leverages `customFolderColorsMap` for $O(1)$ lookups. | `getStyle()`, `getEffectiveStyle()` |
| [ColorResolver.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/ColorResolver.ts) | Core mathematical color and opacity progression engine. Computes colors for `hierarchy`, `cycle`, `monochromatic`, and `heatmap` modes, calculates WCAG contrast, and applies depth opacity decay. | `resolveColor()`, `resolveOpacity()`, `resolveTextColor()`, `getCurrentPalette()`, `getFastPathSlashes()` |
| [BaseCssGenerator.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/BaseCssGenerator.ts) | Generates global layout rules, stealth mode styles, active glow effects, and pseudo-element section divider lines (`::before` / `::after`). | `generateGlobalBaseCss()`, `generateDividerCss()`, `generateStealthCss()` |
| [CssGrouper.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/CssGrouper.ts) | High-performance CSS rule deduplication engine. Groups identical style declarations by selector signature keys and chunks selectors into groups of 500 to prevent browser selector limits. | `add()`, `addRaw()`, `build()` |
| [RainbowManager.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/RainbowManager.ts) | Multi-stop neon rainbow and text gradient generator. Creates theme-aware linear-gradient rules for title text with contrast boosting and bounded `LRUCache(1024)` memoization. | `buildGradientCss()`, `resolveRootSpectrum()`, `resolveCustomStops()` |
| [DividerManager.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/DividerManager.ts) | Section divider manager. Syncs section divider chips and Markdown hover popovers without modifying physical child tree nodes. Features unified desktop and mobile DOM target resolution via `findTargetElement()`. | `syncDividers()`, `findTargetElement()`, `hasAnyDividers()`, `clean()` |
| [IconManager.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/IconManager.ts) | Public facade API for the icon engine. Delegates SVG fetching, Data-URI generation, and icon validation to `IconRepository`. | `getAutoIconData()`, `getIconSvg()`, `getDataUri()`, `isValidIcon()`, `preNormalizeIcon()` |
| [IconRepository.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/IconRepository.ts) | Coordinates the multi-tier icon resolution engine. Manages bounded LRU caches (`_normCache`, `_dataUriCache`, `_findPackIconCache`, `_autoIconResultCache`, `_iconValidityCache`) for zero-allocation SVG operations. | `getAutoIconData()`, `getIconSvg()`, `isValidIcon()`, `findIconInPacks()` |
| [IconRuleSet.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/IconRuleSet.ts) | Dedicated custom user rule engine (SRP). Evaluates rules with native string operator modes (`contains`, `exact`, `starts_with`, `ends_with`, `regex`), target scoping (`folders`, `files`, `all`), context isolation (Incident #42), and a dedicated 2048-entry LRU cache. | `build()`, `lookup()`, `toAutoIconDataList()`, `parseRule()`, `formatRule()` |
| [CategoryTrie.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/CategoryTrie.ts) | Node-based Prefix Trie (`TrieNode`) matching tokenized words against character prefix branches. Pre-sorts built-in categories by priority at build time for instant $O(N)$ priority returns, backed by a 512-entry LRU memoization cache. | `build()`, `lookup()`, `insertWord()` |
| [IconPackIndex.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/core/IconPackIndex.ts) | Icon pack registry and search engine. Manages custom & installed packs (Lucide, Simple Icons, Tabler, FontAwesome), breaks ties using `PACK_PRIORITY`, provides centralized static pack ID and prefix matching (`matchesPackId`, `getPackPrefix`), and performs stem-aware 1D Levenshtein fuzzy search. | `registerPack()`, `findIcon()`, `searchFuzzy()`, `matchesPackId()`, `getPackPrefix()` |

---

### 2.2 Services Subsystem (`src/services/`)

Services manage workspace window integration, background DOM observation, event tracking, and adopted stylesheet application.

| File | Purpose & Responsibilities | Key Functions / Methods |
| :--- | :--- | :--- |
| [PluginLifecycleService.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/PluginLifecycleService.ts) | Coordinates plugin initialization, multi-window hooks (`window-open`), document tracking, layout ready hooks, centralized vault cache event registration, and deferred idle background task scheduling (`requestIdleCallback`). | `init()`, `onLayoutReady()`, `registerWindowHooks()`, `unload()` |
| [DOMObserverService.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/DOMObserverService.ts) | Manages high-performance divider mutation observers strictly scoped to file explorer containers. Eliminates body class observers and features an active scroll-suppression guard (`isScrollingPublic`) with 120ms debouncing. | `initDividerObserver()`, `handleScroll()`, `disconnect()` |
| [EventTrackerService.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/EventTrackerService.ts) | Listens to vault events (`create`, `modify`, `delete`, `rename`, `css-change`). Automatically updates `customFolderColorsMap` keys on path renames and tracks active files across all workspace documents. Scopes file modification events to prevent unnecessary note editing reflows. | `registerVaultEvents()`, `registerActiveFileTracker()`, `updateActiveDocumentState()` |
| [AdoptedStyleSheetService.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/AdoptedStyleSheetService.ts) | Manages programmatic `CSSStyleSheet` instances attached directly to `document.adoptedStyleSheets` across all workspace windows for zero-DOM layout reflowing. | `updateStyles()`, `attachToDocument()`, `detachFromDocument()`, `unload()` |
| [AnimatedIconService.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/AnimatedIconService.ts) | Facade orchestrator for live animated SVG icons. Coordinates lifecycle events, settings synchronization, cache invalidations, and pre-registration (`_registeredAnimatedTargets`), delegating specific domain responsibilities to cohesive modular services in `src/services/animation/`. | `isAnimatedIcon()`, `getAnimatedIconElement()`, `syncAnimatedIcons()`, `registerActiveAnimatedTarget()`, `clearRegisteredAnimatedTargets()`, `destroy()` |

#### 2.2.1 Animation Subsystem Domain Services (`src/services/animation/`)

Modular, single-responsibility OOP domain services adhering to SOLID and DRY principles:

| File | Purpose & Responsibilities | Key Functions / Methods |
| :--- | :--- | :--- |
| [AnimationTypes.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/animation/AnimationTypes.ts) | Core types, interfaces, state representations (`RegisteredAnimatedTarget`, `AnimationPlaybackState`), pack prefix sets, and centralized `ANIMATION_SELECTORS` constants. | `ANIMATION_SELECTORS`, `ANIMATED_PACK_PREFIXES`, `RegisteredAnimatedTarget` |
| [AnimationClassifier.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/animation/AnimationClassifier.ts) | Fast classification of SVG animation markup with $O(1)$ prefix pre-checks (`line-md-`, `linemd-`), regex inspection, and internal `Map` caches for infinite vs single-shot and ping-pong looping icons. | `isAnimatedIcon()`, `isSmilAnimated()`, `isLoopingAnimatedIcon()`, `clearCache()` |
| [AnimationTemplateFactory.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/animation/AnimationTemplateFactory.ts) | SVG parsing, XSS sanitization (stripping scripts and on* event handlers), automatic elimination of bounding boxes and 32x32 hit targets, and template caching in `LRUCache<string, HTMLElement>(256)`. | `getTemplate()`, `stripOuterBoxes()`, `clearCache()` |
| [AnimationViewportManager.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/animation/AnimationViewportManager.ts) | Single `IntersectionObserver` viewport culling, off-screen CPU suspension (`pauseAnimations()`), document `visibilitychange` synchronization, and Chromium off-screen SMIL syncbase recovery via fresh SVG cloning. | `observe()`, `unobserve()`, `wakeElement()`, `syncSpeed()`, `destroy()` |
| [AnimationPlaybackEngine.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/animation/AnimationPlaybackEngine.ts) | Delegated click handling, 300ms double-click throttling, dual-state morph triggers (A/B state machines), SMIL timebase restarts, and Web Animations API cancellation/reset. | `handleDelegatedClick()`, `replayElement()`, `replayTargetByPath()` |
| [AnimationDomMounter.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/services/animation/AnimationDomMounter.ts) | DRY DOM element reconciliation, row state synchronization (`cf-animated-icon-active`, `cf-has-animated-closed`, `cf-has-animated-open`), stale icon removal, and unified DOM mounting. | `syncActiveTargets()`, `mountOrUpdateLiveIcon()`, `clearAllLiveIcons()` |

---

### 2.3 Vector & AI Integrations Subsystem (`src/integrations/`)

Integrations provide intelligent AI classification, offline vector matching, graph sync, tag sync, and third-party plugin styling.

| File | Purpose & Responsibilities | Key Functions / Methods |
| :--- | :--- | :--- |
| [embedingmodel.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/integrations/embedingmodel.ts) | Two-mode vector classification engine. Mode 1: offline IDF-weighted inverted token/3-gram index, Unicode-safe `cleanSemanticTitle()`, brand/extension/phrase/person fast exits, and margin-gated disambiguation. Mode 2: batched `/api/embed` with 4-stage `findBestIconsDense()` (1-bit Hamming shortlist, `Int8`/`Float32` rescore + pooling, z-score calibration + coarse-domain prior, RRF fusion, abstention, optional margin-gated `tieBreaker`). | `findBestIcons()`, `findBestIconsDense()`, `fetchNeuralEmbeddingsBatch()`, `buildEnrichedPrompt()`, `classifyTargetsAsync()`, `getBatchVectorCandidatesAsync()` |
| [conceptAnchors.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/integrations/conceptAnchors.ts) | Pure deterministic `CONCEPT_ANCHORS` v2.0 taxonomy (47 concepts, 376 anchors: 5 positives incl. multilingual + 3 hard negatives + icons + affinities), `CONCEPT_ANCHOR_HASH`, multi-anchor pooling, z-score/softmax calibration, and coarse-domain prior inference. | `CONCEPT_ANCHORS`, `computeAnchorContentHash()`, `poolAnchorSimilarities()`, `calibrateConceptScores()`, `inferCoarseDomainPrior()` |
| [embeddingVectorOps.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/integrations/embeddingVectorOps.ts) | Pure vector math, Matryoshka capability gating (incl. `embeddinggemma`), asymmetric prefix presets (`resolvePrefixTemplate`), `Int8`/1-bit quantization, `shortlistByHamming()`, RRF fusion, and versioned cache-key generation. | `resolvePrefixTemplate()`, `sliceAndNormalizeMatryoshka()`, `shortlistByHamming()`, `storeQuantizedVector()`, `reciprocalRankFusion()`, `buildVersionedCacheKey()` |
| [AIIconClassifier.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/integrations/AIIconClassifier.ts) | Online LLM auto-assignment service. Coordinates Gemini, Claude, OpenAI, and Ollama providers with candidate resolution, enforcing the `WHOLE-TITLE SEMANTIC ANALYSIS RULE` and sanitizing response payloads. | `classifyVault()`, `constructSystemPrompt()`, `parseJsonResponse()`, `resolveSmartIcon()` |
| [NotebookNavigator.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/integrations/NotebookNavigator.ts) | Integration for the *Notebook Navigator* community plugin. Features a dual-target container slot selector architecture (`.nn-file-icon-slot` and `.nn-file-icon:not(.nn-file-icon-slot *)`), decoupled background gating (`isSupported`), and streamlined selector helpers. | `generateIntegratedStyles()`, `isSupported()`, `showFileBg()` |
| [GraphColorSync.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/integrations/GraphColorSync.ts) | Synchronizes vault folder colors with Obsidian's native 2D/3D Graph View nodes. | `syncGraphColors()` |
| [TagColorSync.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/integrations/TagColorSync.ts) | Generates memory-efficient Flyweight CSS rules for colored tags (`#tag`) across editor, reading view, and sidebar Tag Pane. Supports O(0) in-flight folder color reuse and iterative stack DFS. | `generateCss()`, `clearCache()` |
| [OutlineSync.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/integrations/OutlineSync.ts) | Generates Flyweight CSS rules synchronizing the Outline Pane table of contents and in-note headings (H1–H6) with active palettes and theme fallbacks. | `generateCss()`, `clearCache()` |

---

### 2.4 Internationalization Subsystem (`src/lang/`)

Compile-time type-safe multi-language system providing complete localization.

| File | Purpose & Responsibilities |
| :--- | :--- |
| [helpers.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/helpers.ts) | Provides the strictly typed `t(key, vars)` translation helper, detects active Obsidian locale, and falls back to English. |
| [en.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/locale/en.ts) | **Source of truth** language dictionary (`as const`). Defines 454 translation keys. |
| [de.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/locale/de.ts) | German localization dictionary. |
| [es.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/locale/es.ts) | Spanish localization dictionary. |
| [fr.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/locale/fr.ts) | French localization dictionary. |
| [ja.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/locale/ja.ts) | Japanese localization dictionary. |
| [sk.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/locale/sk.ts) | Slovak localization dictionary. |
| [zh-cn.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/locale/zh-cn.ts) | Simplified Chinese localization dictionary. |
| [zh-tw.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/lang/locale/zh-tw.ts) | Traditional Chinese localization dictionary. |

---

### 2.5 Common Utilities & Constants Subsystem (`src/common/`)

Shared utility functions, data structures, and type definitions.

| File | Purpose & Responsibilities | Key Functions / Structs |
| :--- | :--- | :--- |
| [LRUCache.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/common/LRUCache.ts) | Generic bounded $O(1)$ Least Recently Used cache implementation. Uses zero-allocation `.keys().next().value` eviction. | `get()`, `set()`, `has()`, `clear()` |
| [utils.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/common/utils.ts) | Performance-critical utility functions: fast-path `safeEscape()`, fast-path `normalizeVaultPath()`, `hexToRgbObj()`, and RGB brightness adjustments. | `safeEscape()`, `normalizeVaultPath()`, `hexToRgbObj()`, `parseCustomPalette()` |
| [VaultUtils.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/common/VaultUtils.ts) | Vault helper functions for counting child files and subfolders in background tasks. | `countItems()` |
| [constants.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/common/constants.ts) | Defines built-in auto-icon categories (`AUTO_ICON_CATEGORIES`), standard palettes (`PALETTES`), default settings (`DEFAULT_SETTINGS`), and icon pack priorities (`PACK_PRIORITY`). | `AUTO_ICON_CATEGORIES`, `PACK_PRIORITY`, `DEFAULT_SETTINGS` |
| [types.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/common/types.ts) | Defines core TypeScript interfaces (`IColorfulFoldersPlugin`, `FolderStyle`, `ColorfulFoldersSettings`, `StyleContext`, `AutoIconData`). | `IColorfulFoldersPlugin`, `FolderStyle`, `ColorfulFoldersSettings` |

---

### 2.6 Entrypoint & UI Subsystem (`src/` & `src/ui/`)

Main plugin entrypoint, settings tab, modular setting sections, modals, and context menus.

| File | Purpose & Responsibilities | Key Components |
| :--- | :--- | :--- |
| [main.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/main.ts) | Main plugin entry point (`ColorfulFoldersPlugin`). Initializes services, handles settings loading/saving (`loadSettings`/`saveSettings`), runs parallel factory reset (`hardReset()`), manages modular local icon storage (`localCustomIcons`, `loadLocalCustomIcons`, `saveLocalCustomIcons`), provides non-allocating O(1) icon getters (`getCustomIcon`, `getCustomIconsMap`), manages debounced style updates, consolidates container queries (`queryExplorerContainers`), synchronizes runtime settings across child modules (`syncRuntimeSettings`), and maintains `customFolderColorsMap`. | `onload()`, `onunload()`, `loadSettings()`, `saveSettings()`, `hardReset()`, `getCustomIcon()`, `getCustomIconsMap()`, `loadLocalCustomIcons()`, `queryExplorerContainers()`, `syncRuntimeSettings()` |
| [SettingTab.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/SettingTab.ts) | Plugin setting tab container in Obsidian's preferences window. Coordinates rendering of modular setting sections. | `display()` |
| [MenuHelper.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/MenuHelper.ts) | Context menu integration. Prepends style, color, icon, and divider management items to file explorer right-click menus. | `addFileMenuItems()` |
| [BaseCfModal.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/modals/BaseCfModal.ts) | Abstract OOP base class for `ColorPickerModal` and `DividerModal`, providing reusable segmented controls, compact sliders, toggle icon buttons, and icon rendering. | `createSegmentedControl()`, `createCompactSlider()`, `createToggleIconButton()`, `renderIconInto()` |
| [ColorPicker.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/components/ColorPicker.ts) | Reusable color picker UI component with custom hex inputs and palette presets. | `render()` |
| [VirtualizedIconGrid.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/components/VirtualizedIconGrid.ts) | High-performance virtualized icon grid component shared across icon-picking modals. | `render()` |
| [SettingSection.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/settings/SettingSection.ts) | Abstract base class for all modular setting sections. Encapsulates protected `refreshTab()` template method, eliminating type-unsafe display casts across 23 sub-setting call sites. | `render()`, `refreshTab()` |
| [GeneralSettingSection.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/settings/GeneralSettingSection.ts) | Renders color mode, palette selection, brightness, and opacity controls. | `render()` |
| [IconSettingSection.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/settings/IconSettingSection.ts) | Renders auto-icon toggles, icon scale, default icon overrides, and custom icon rules. | `render()` |
| [FeaturesSettingSection.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/settings/FeaturesSettingSection.ts) | Controls section dividers, text gradients, graph sync, and Notebook Navigator integration. | `render()` |
| [AISettingSection.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/settings/AISettingSection.ts) | Configures LLM API providers (Gemini, Claude, OpenAI, Ollama), vector classification engines, and triggers auto-assign scans. | `render()` |
| [PrivacySettingSection.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/settings/PrivacySettingSection.ts) | Manages privacy consent, data backup export/import, and style clearing. | `render()` |
| [ColorPickerModal.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/modals/ColorPickerModal.ts) | Interactive modal for customizing folder colors, text styling, custom icons, and partial-field batch application. | `onOpen()`, `applyModifiedFields()` |
| [IconPickerModal.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/modals/IconPickerModal.ts) | Grid-based icon browser supporting search across thousands of installed icons. | `onOpen()` |
| [DividerModal.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/modals/DividerModal.ts) | 2-column bento modal for configuring section divider text, line thickness, pill mode toggle, and glassmorphism. | `onOpen()` |
| [PasswordModal.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/modals/PasswordModal.ts) | Password authentication modal for protected operations. | `onOpen()` |
| [ConfirmModal.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/modals/ConfirmModal.ts) | Confirmation dialog modal. | `onOpen()` |
| [ChangelogModal.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/modals/ChangelogModal.ts) | Modal displaying plugin update release notes. | `onOpen()` |
| [HoverMessageModal.ts](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/src/ui/modals/HoverMessageModal.ts) | Modal displaying hover tooltips and Markdown popover editor with transparent header/footer. | `onOpen()` |

---

## ⚡ 3. The Multi-Tier Icon Engine Breakdown

When a note or folder enters the viewport, `IconRepository` resolves its visual icon using a multi-tier resolution chain:

```mermaid
flowchart TD
    A[Node Render Call] --> T0{Tier 0: Note Frontmatter}
    T0 -- Priority 2500 --> B0[Return Explicit Frontmatter Icon]
    T0 -- Miss --> T05{Tier 0.5: Tag Sync Match}
    T05 -- Priority 2200 --> B05[Return Tag-Synced Icon]
    T05 -- Miss --> T08{Tier 0.8: Custom User Rules IconRuleSet}
    T08 -- User Priority 1-100 --> B08[Return Rule Match itemContexts only]
    T08 -- Miss --> T09{Tier 0.9: Non-MD Extension}
    T09 -- Priority 2000 & isFile --> B09[Return Static Extension Icon]
    T09 -- Miss --> T1{Tier 1: Exact Pack Match}
    T1 -- Priority 1800 --> B1[Return Exact Pack Icon]
    T1 -- Miss --> T2{Tier 2 & 3: Priority Category Trie}
    T2 -- Priority 80-140 --> C[Return Category Match]
    T2 -- Miss --> T4{Tier 4: Stem Fuzzy Search}
    T4 -- Priority 50 --> D[Return 1D Levenshtein Match]
    T4 -- Miss --> T5{Tier 5: Concept & Sentence Palette Hash}
    T5 -- Multi-Word --> E[Return Hash Pick from Sentence Palette]
    T5 -- Single Word --> F[Return Hash Pick from Concept Palette]
```

1. **Tier 0: Note Frontmatter (Priority 2500)**: Checks note frontmatter metadata (`icon:`, `iconId:`, `emoji:`, `icon-id:`) via Obsidian's `metadataCache`.
2. **Tier 0.5: Tag-Driven Auto-Icon (Priority 2200)**: Gated by `tagSyncEnabled`. Matches note tags against tag sync rules or category definitions.
3. **Tier 0.8: Custom User Rules (`IconRuleSet.ts`) (User Priority 1–100, Default 100)**: Evaluates user-defined rules (`customIconRules`) against `itemContexts` only (omitting `parentFolder` per Incident #42). Evaluated before generic extensions with operator matching modes (`contains`, `exact`, `starts_with`, `ends_with`, `regex`) and target scoping (`folders`, `files`, `all`).
4. **Tier 0.9: File Extension Awareness (Priority 2000)**: Pre-compiled static descriptor map (`EXTENSION_AUTO_ICONS`) providing zero-allocation mapping for non-markdown files (`.pdf`, `.png`, `.ts`, etc.). Strictly gated by `isFile !== false` to exclude folders with dots.
5. **Tier 1: Exact Pack Match (Priority 1800)**: Deferred hyphenated pack key lookups (`"github.md"` $\rightarrow$ `simple-icons-github`) via `IconPackIndex`.
6. **Tier 2 & 3: Priority Category Trie (Priority 80–140)**: Prefix matching in `CategoryTrie` backed by a 512-entry LRU cache. Uses `parentFolder` strictly as a secondary fallback hint.
7. **Tier 4: Stem-Aware Fuzzy Search (Priority 50)**: 1D single-row Levenshtein distance matching with word-boundary alignment pruning.
8. **Tier 5: Sentence & Concept Palette Fallbacks (Priority 30)**: Deterministic string hashing picking from curated **Sentence** or **Concept** palettes.

---

## 🔒 4. Zero-DOM & Adopted Stylesheets Architecture

Colorful Folders avoids physical HTML node injection into Obsidian's file tree to guarantee:
1. **Third-Party Observer Immunity**: No `childList` DOM mutations $\rightarrow$ zero observer loops with plugins like *Smart Connections*.
2. **Native Browser Performance**: Visual rendering runs in the browser's native C++ engine via `document.adoptedStyleSheets` with $O(1)$ element paint cost.
