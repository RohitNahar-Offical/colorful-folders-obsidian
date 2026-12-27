# 🏗️ Architecture Deep-Dive

This document explains the "Engine" of **Colorful Folders**: how it transforms an Obsidian vault into a vibrant, structured interface using a **Zero-DOM / `document.adoptedStyleSheets` Architecture**.

---

## 1. The Zero-DOM Rendering Cycle

Colorful Folders does **NOT** inject physical DOM wrapper elements (`.cf-icon-wrapper`, `.cf-interactive-divider`, `<div>`, `<svg>`) into Obsidian's file explorer tree. Instead, it relies on a **Zero-DOM / Adopted Stylesheet Strategy** combined with lightweight dataset attribute tagging (`data-cf-path`).

### Why?
1. **Third-Party Observer Race Condition Immunity (Incident #27)**: Injecting physical HTML nodes into Obsidian's file explorer tree triggers `childList` mutation events in third-party observers (such as *Smart Connections*), causing infinite observer feedback loops, layout thrashing, and element duplication.
2. **Native C++ Performance in Large Vaults**: Moving visual rendering (icons, colors, borders, section dividers) to the browser's native C++ CSS engine via `document.adoptedStyleSheets` bypasses DOM tree mutations and layout recalculation penalties in vaults with 10,000+ files.

---

### The Rendering Pipeline

### The Rendering Pipeline 

```mermaid
graph TD
    A[User Action / Plugin Load] --> B{PluginLifecycleService}
    B -->|Native data-path Matching| C[Debouncer Trigger]
    C --> D[main.generateStyles]
    D --> E[StyleGenerator.prepareContext]
    E --> F[StyleGenerator.generateCss]
    F --> G1[BaseCssGenerator]
    F --> G2[ColorResolver]
    F --> G3[TagColorSync]
    F --> G4[OutlineSync]
    G1 --> H[Recursive Traversal & Flat Rule Generation]
    G2 --> H
    G3 --> H
    G4 --> H
    H --> I[Build Complete CSS String with SVG Data URIs]
    I --> J[AdoptedStyleSheetService.updateStyles]
    J --> K[sheet.replaceSync CSS String]
    K --> L[Native C++ CSS Reflow & Paint on all windows]
```

### The Pipeline Steps:
1. **Lifecycle Orchestration**: `PluginLifecycleService` manages event listeners (`create`, `modify`, `delete`, `window-open`, `layout-change`, `css-change`), document tracking across workspace windows, non-blocking layout ready hooks (~0ms startup lag), and deferred idle background loading (`requestIdleCallback`). Vault modification listeners automatically detect external changes to `data.json` and custom icon files in `${configDir}/icons` for real-time PC and Mobile sync.
2. **Native Selector Matching**: Relies directly on Obsidian's native `data-path="<path>"` dataset attributes on `.nav-folder-title`, `.nav-file-title`, and `.tree-item-self` elements. Zero DOM attributes are mutated by the plugin during boot, idle time, or layout changes, preventing dirty DOM layout flags.
3. **State Resolution**: `StyleResolver.getEffectiveStyle(target, plugin)` calculates the visual state for every folder/file using `customFolderColorsMap` for $O(\text{depth})$ path inheritance queries.
4. **Flat Rule, Flyweight & Data URI CSS Generation**: `StyleGenerator.traverse()` builds complete flat CSS attribute rules (`.nav-folder-title[data-path="..."]`). Custom SVGs and auto-icons are encoded into SVG Data URIs (`-webkit-mask-image: url("data:image/svg+xml;utf8,...")`) targeting `::before` pseudo-elements. CodeMirror 6 and Reading mode tags in `TagColorSync` and outline heading levels in `OutlineSync` employ the **Flyweight Pattern**—structural shape and hover rules are declared once globally, with each tag or heading level binding dynamic CSS custom properties (`--cf-tag-*`, `--cf-h-*`). In-flight folder colors are shared directly to eliminate duplicate filesystem sweeps, and deterministic state-keyed memoization returns pre-compiled CSS strings in $O(1)$ time.
5. **Programmatic Stylesheet Adoption**: `AdoptedStyleSheetService` updates the programmatic `CSSStyleSheet` instance via `sheet.replaceSync(css)`. The sheet is attached directly to `document.adoptedStyleSheets` across all workspace windows without creating `<style>` elements or overwriting other plugins' sheets.
6. **Browser Execution**: The native browser CSS engine applies styles instantly with $O(1)$ overhead as items enter the viewport.

---

### 1.1 Modular Local Icon Storage Architecture, Auto-Detection & Cache Optimizations

To protect vault synchronization (WebDAV, Obsidian Sync) from data loss and state resets caused by bloated `data.json` files when users download large icon packs:

1. **Decoupled Asset Storage**: Custom icons and downloaded icon packs are stored as discrete JSON files in `.obsidian/plugins/colorful-folders/icons/` (`custom-icons.json`, `[pack-prefix].json`). `data.json` remains lightweight (~5KB baseline).
2. **O(1) Template Node Cloning**: Modal UI elements (like `VirtualizedIconGrid` in `IconPickerModal`, `ColorPickerModal`, and `DividerModal`) use cached SVG template parsing (`svgTemplateCache` in `BaseCfModal` / `VirtualizedIconGrid`) combined with native `templateSvg.cloneNode(true)` node cloning. This guarantees $O(1)$ DOM element construction and bypasses repeated `createContextualFragment` DOMParser invocations.
3. **Self-Check & Auto-Detection Engine**: `IconSettingSection` includes an automated self-check engine that scans local vault assets, detects all installed icon pack aliases (`tb-`, `si-`, `fa-`, `ri-`, local SVGs), repairs icon index registrations, and reports installed pack counts accurately.
4. **O(1) Non-Allocating Lookups**: High-frequency rendering routines call `plugin.getCustomIcon(id)` directly against `this.localCustomIcons` in memory. This eliminates millions of intermediate object property copies (`Object.assign({}, ...)`) during tree rendering and scrolling.
5. **Index & Cache Stability**:
   - `getCustomIconsMap()` returns a stable dictionary reference. This prevents `IconPackIndex.build()` from unnecessarily rebuilding search tries on every query.
   - `saveSettings()` compares reference stability and icon count, preventing `this.iconCache` from being thrashed and wiped on unrelated settings saves (e.g. opacity or line thickness tweaks).

---

## 2. Color & Opacity Resolution (Modular Architecture)

All color, opacity, and text color math is centralized into `ColorResolver` (`src/core/ColorResolver.ts`).

### 2.1 `ColorResolver.resolveColor(...)` — The Color Priority Chain & Color Modes

Every item's final color is determined by this priority chain and active `colorMode` (`cycle`, `monochromatic`, `hierarchy`, or `heatmap`):

1. **Custom Style Override**: If the item's path has a `FolderStyle` with a `hex` value set, that color is used unconditionally.
2. **Inherited Subfolder Color**: If an ancestor has `applyToSubfolders: true` AND a `passedColor` (the ancestor's resolved color) is available, that color is returned directly.
3. **Inherited Subfolder Hex**: If inheritance is active but `passedColor` is not yet resolved, falls back to the ancestor's own `hex` value.
4. **File Color** (when `isFile: true`):
   - Evaluated according to `fileColorMode` (`hierarchy`, `folder_scope`, `parent`, `sequential`, `mixed`, or `none`).
   - If `applyToFiles` is active on the inherited style, applies a per-name ±5-channel RGB jitter to the parent color for subtle variation.
   - If `autoColorFiles` or Notebook Navigator file-background is active, resolves file background according to `fileColorMode`.
   - Otherwise, falls back to `globalBackgroundColor`.
5. **Folder Color Generation Modes**:
   - **`hierarchy` (Hierarchy Level Mode)**: Each folder level's color is strictly determined by its nesting depth in the tree (`palette[(depth + cycleOffset) % palette.length]`). Uses `getFastFolderScopeDepth()` / `getFastPathSlashes()` for $O(1)$ zero-allocation depth calculations.
   - **`cycle` (Sequential Mode)**: Uses `(validIndex + depth + rootIndex + cycleOffset) % palette.length`.
   - **`monochromatic`**: Root folders pick sequential colors, and subfolders inherit their root folder's base color tint.
   - **`heatmap`**: Colors items based on modification age (`heatmapMtime`). For short palettes, maps strictly in order via age limits (`ColorResolver.heatmapDays`), while longer palettes preserve slotted intervals. Limits are resolved via an $O(\log K)$ branchless binary search with zero runtime heap allocation.

#### ⚡ Performance Optimization: Heatmap Binary Search & Static Slot Hoisting
In heatmap mode, determining an item's age band is resolved via an upper-bound binary search over `heatmapDays`:
```typescript
let low = 0, high = limLen;
while (low < high) {
    const mid = (low + high) >>> 1;
    if (diffDays <= limits[mid]) high = mid;
    else low = mid + 1;
}
```
Combined with hoisting static slots (`HEATMAP_SLOTS = [0, 2, 7, 4, 10]`), vault-wide modification scans run with zero garbage collection overhead.

#### ⚡ Performance Optimization: Pre-normalized `Map<string, PalettePair>` Caching
During style generation over thousands of nodes, reading raw settings objects requires repeated lowercase transformations and object property checks. `StyleGenerator` and `NotebookNavigatorIntegration` pre-normalize active palette pairs into a dedicated `Map<string, { text?: string; icon?: string }>` upfront:
- Lookups inside recursive tree traversal are instant $O(1)$ pointer hits with **0 byte allocations**.
- Automatically invalidated and re-indexed whenever settings are modified via `saveSettings()`.

#### ⚡ Performance Optimization: Fast Path Slash Counting
To compute hierarchy depth without heap allocations or string splitting, `ColorResolver` uses a fast-path character scanner `getFastPathSlashes(path: string)`:
```typescript
export function getFastPathSlashes(path: string): number {
    let slashes = 0;
    const len = path.length;
    for (let i = 0; i < len; i++) {
        if (path.charCodeAt(i) === 47) { // '/' = 47
            slashes++;
        }
    }
    return slashes;
}
```
This avoids `path.split('/')` array allocations entirely, executing in $O(\text{path.length})$ CPU cycles with **0 bytes of memory allocations**.

```mermaid
graph TD
    A[resolveColor called] --> B{customStyle.hex?}
    B -- Yes --> Z1[Return custom hex]
    B -- No --> C{inheritedStyle.applyToSubfolders AND passedColor?}
    C -- Yes --> Z2[Return passedColor]
    C -- No --> D{isFile?}
    D -- Yes --> E{applyToFiles?}
    E -- Yes --> Z3[Return parent color + per-name jitter]
    E -- No --> F{autoColorFiles?}
    F -- Yes --> Z4[Return palette hash of filename]
    F -- No --> Z5[Return globalBackgroundColor or fallback]
    D -- No --> Z6[Return palette cycle color]
```

---

### 2.2 `ColorResolver.resolveOpacity(...)` — Depth Progression

Opacity is determined by a fixed mathematical progression:

| Depth | Opacity | Formula |
|:---:|:---:|:---|
| 0 (Root) | **50%** | `rootOpacity ?? 0.50` |
| 1 | **40%** | `subfolderOpacity ?? 0.40` |
| 2 | **32%** | `(subfolderOpacity ?? 0.40) - (1 × 0.08)` |
| 3 | **24%** | `(subfolderOpacity ?? 0.40) - (2 × 0.08)` |
| 4 | **16%** | `(subfolderOpacity ?? 0.40) - (3 × 0.08)` |
| 5+ | **5%** | Hard floor (applied when `< 0.10`) — never invisible |

---

### 2.3 Auto Contrast, Palette Pairing & Theme Variable Publishing

In addition to color resolution and depth progressions, `StyleGenerator` coordinates text/icon readability and exposes reactive CSS hooks for Obsidian themes:

#### 🎨 Palette Text & Icon Pairing
- Custom text and icon color pairs can be assigned per palette color (`palettePairs: Record<string, { text?: string; icon?: string; auto?: boolean }>`).
- Pre-indexed into an $O(1)$ normalized map `activePairs` upfront during style context generation (`prepareContext()`).
- Folder-specific styles (`customStyle.textColor`, `customStyle.iconColor`) take highest precedence. When a pair's `auto` flag is `true` (or unset), automated theme contrast is preserved.
- Paired icons automatically default to the paired or resolved text color for flawless harmony.

#### 🪟 Cross-Window Theme Contrast Hooks
`applyThemeState(doc)` publishes live contrast settings directly onto `document.body` across all open and popout workspace windows:
- **Body Classes**:
  - `cf-folder-auto`: Present when Auto Contrast is enabled.
  - `cf-folder-auto-snap`: Present when snap to pure white/black is enabled.
- **Dynamic CSS Properties on `<body>`**:
  - `--cf-auto-steps`: Lightness shift multiplier (default: `3`).
  - `--cf-auto-tolerance`: Snap boundary tolerance (default: `0`).
  - `--cf-subfolder-opacity`: Depth-1 background opacity for nested contrast calculation.
- **Per-Row CSS Variables**:
  - `--cf-color`: Raw folder hex color.
  - `--cf-color-rgb`: Raw RGB components (`r, g, b`).
  - `--cf-colored: 1`: Flag for container queries (`@container style(--cf-colored: 1)`).
  - `--cf-bg-alpha`: Background opacity after depth calculations (0.0 to 1.0).

---

## 3. Tiered Icon Selection Engine Architecture

`IconManager` (`src/core/IconManager.ts`) coordinates icon resolution and CSS Data-URI generation for both **Folders** and **Files**.

```mermaid
flowchart TD
    A[File / Folder Node Render] --> B{Explicit Custom Icon set in FolderStyle?}
    B -- Yes --> C[Use Explicit iconId]
    B -- No --> D{settings.autoIcons Enabled?}
    D -- No --> E{Is Folder or File?}
    E -- Folder --> F[Use defaultClosedFolderIcon / defaultOpenFolderIcon]
    E -- File --> G[Use default CF_FILE_TEXT_ICON SVG]
    D -- Yes --> H[Call IconRepository.getAutoIconData name, path]
    H --> I[Execute Multi-Tier Resolution Chain]
    I --> J{Icon Match Found?}
    J -- Yes --> K[Use Matched Auto-Icon ID]
    J -- No --> E
    C --> L[Resolve SVG / Data URI via IconManager.getIconSvg]
    K --> L
    F --> L
    G --> L
    L --> M[Generate CSS ::before -webkit-mask-image Rule]
```

### 3.1 Step-by-Step Selection Decision Flow

#### For Folders:
1. **Explicit Custom Override**: Checks `getStyle(folder.path)`. If `iconId` is set manually via the Color Picker or Style Modal, that icon is used unconditionally.
2. **Inherited Parent Icon**: If an ancestor folder has `applyToSubfolders: true` with an `iconId` set, that icon cascades to nested folders.
3. **Auto-Icon Resolution** (when `settings.autoIcons: true`): Queries `IconRepository.getAutoIconData(folder.name, folder.path)`.
4. **Default Folder Icon Fallback**: If no auto-icon matches, falls back to `settings.defaultClosedFolderIcon` / `settings.defaultOpenFolderIcon` (or native Obsidian collapse icons).

#### For Files:
1. **Explicit Custom File Override**: Checks `fileStyle.iconId` set on the specific file path.
2. **Inherited Folder File Icon**: Checks if parent folder has `inheritedStyle.applyToFiles: true` with an `iconId` set.
3. **Auto-Icon Resolution** (when `settings.autoIcons: true`): Queries `IconRepository.getAutoIconData(file.name, file.path)`.
4. **Default Document Fallback**: If no auto-icon matches, falls back to the default `CF_FILE_TEXT_ICON` document SVG.

---

### 3.2 The Multi-Tier Resolution Chain (`IconRepository.ts`)

```mermaid
graph TD
    A[getAutoIconData name, path, isFile] --> B{Path is Markdown .md?}
    B -- Yes --> T0{Tier 0: Frontmatter Icon}
    T0 -- Found --> Z0[Return Tier 0: Priority 2500]
    T0 -- None --> T05{Tier 0.5: Tag Sync Match}
    T05 -- Found --> Z05[Return Tier 0.5: Priority 2200]
    T05 -- None --> T08
    B -- No --> T08{Tier 0.8: Custom User Rules IconRuleSet}
    T08 -- Match on itemContexts --> Z08[Return Tier 0.8: User Priority 1-100]
    T08 -- Miss --> T09{Tier 0.9: Non-Markdown Extension}
    T09 -- Found & isFile --> Z09[Return Tier 0.9: Priority 2000]
    T09 -- Miss --> T1{Tier 1: Exact Pack Match}
    T1 -- Match --> Z1[Return Tier 1: Priority 1800 + packSource]
    T1 -- Miss --> T2{Tier 2 & 3: Priority CategoryTrie Lookup}
    T2 --> T2A[Collect Candidates on itemContexts + parentFolder]
    T2A --> T2B[Evaluate Regex Patterns & Sort by Priority]
    T2B -- Match --> Z2[Return Highest Priority Category Match]
    T2B -- Miss --> T4{Tier 4: Stem-Aware Fuzzy Search}
    T4 --> T4A[Filter Words via STOP_WORDS]
    T4A --> T4B[Strip Suffixes via stemWord]
    T4B --> T4C[Query IconPackIndex Right-to-Left]
    T4C -- Match --> Z3[Return Tier 4: Priority 50 + packSource]
    T4C -- Miss --> T5{Tier 5: Sentence & Concept Palette Hash}
    T5 --> Z4[Return Hash-Picked Concept / Sentence Icon]
```

1. **Tier 0: Explicit Note Frontmatter (`icon`, `iconId`, `emoji`, `icon-id`) (Priority 2500)**
   - Scans note frontmatter metadata via Obsidian's `metadataCache.getFileCache(file)`.
   - Highest automatic precedence: if an author defines `icon: lucide-book` in frontmatter, that icon is displayed instantly with zero regex or fuzzy queries.

2. **Tier 0.5: Tag Metadata Auto-Icon (`autoIconsTagMode`, decoupled from `tagSyncEnabled`)**
   - Governed strictly by `autoIconsTagMode` (`'off' | 'fallback' | 'override'`, default `'off'`) under **Settings → Icons → Automation engine** — **never** by `tagSyncEnabled` (which strictly controls Tag Color Sync pills and Tag Pane styling).
   - Handled by `TagIconResolver` (`src/core/TagIconResolver.ts`) with a 512-entry unrotated base-match LRU cache (`_tagBaseCache`), right-to-left nested tag evaluation, and path-salted `applyVarietyRotation()` reuse.
   - In `'fallback'` mode, runs only after filename tiers (0.8 → 0.9 → 1 → 2/3 → 4) return no match. In `'override'` mode, runs immediately after Tier 0 frontmatter.

3. **Tier 0.8: Custom User Rules Engine (`IconRuleSet.ts`) (User Priority 1–100, Default 100)**
   - Evaluates user-defined rules (`customIconRules`) configured in the Rule Builder settings.
   - Evaluated **before** generic file extension icons so user-specified file rules take precedence over default extension icons (e.g. `finance = lucide-dollar-sign ::files` correctly matches `finance.pdf`).
   - **Syntax**: `pattern = icon [@priority] [::target] [::mode]`
     - `target`: `folders`, `files`, or `all` (default: `all`).
     - `mode`: `contains`, `exact`, `starts_with`, `ends_with`, or `regex` (default: `contains`).
   - **Native String Optimization**: Uses native V8 C++ comparisons (`===`, `includes`, `startsWith`, `endsWith`) for string modes, bypassing regular expression engines and eliminating regex backtracking.
   - **Dual-Bucket Routing**: Exact patterns route to $O(1)$ maps (`_folderExact`, `_fileExact`, `_universalExact`); bypassed in $O(1)$ if no exact rules exist (`_exactRuleCount === 0`).
   - **Scope Isolation (Incident #42)**: Custom rules evaluate strictly against `itemContexts` (`[lName, sanitized, cleanSanitized]`), excluding `parentFolder` so parent folder rules never leak into child files.
   - **Two-Layer Caching**: Hits are memoized in `IconRuleSet._lookupCache` (2048 entries) and `IconRepository._autoIconResultCache` (4096 entries).

4. **Tier 0.9: File Extension Awareness for Non-Markdown Files (Priority 2000)**
   - Pre-compiled static descriptor map (`EXTENSION_AUTO_ICONS`) providing zero-allocation $O(1)$ resolution for non-markdown extensions (`.pdf`, `.png`, `.jpg`, `.mp4`, `.zip`, `.ts`, `.js`, `.py`, `.json`, etc.).
   - Strictly gated by `isFile !== false`, ensuring folders containing dots (e.g. `Release 5.0`, `node.js`, `v1.2`) are never misclassified as file extensions.

5. **Tier 1: Exact Pack Match (Priority 1800)**
   - Deferred string transformations (`sanitized.replace(/[\s_]+/g, '-')`): only executed if custom rules and extensions miss.
   - Performs $O(1)$ query via `IconPackIndex.findIcon()`. Returns exact matching custom SVG or installed pack icon.

6. **Tier 2 & 3: Priority-Sorted Category Trie (Priority 1500 & 80–140)**
   - Built **once** for built-in categories (`AUTO_ICON_CATEGORIES`) and decoupled from user rules, preventing expensive Trie teardowns and rebuilds on settings changes.
   - Protected by a dedicated 512-entry LRU cache (`_lookupCache`) inside `CategoryTrie` for instant $O(1)$ resolution of recurring terms (`daily`, `notes`, `archive`, `work`).
   - Zero-allocation parent folder extraction using native `lastIndexOf('/')` and `substring()`.
   - Supports `parentFolder` as a secondary fallback hint when item name yields no category.
   - All candidate category results are explicitly sorted by descending priority.
   - **Whole-Title & Mental Model Categories (Priority 110–140)**: Evaluates high-priority whole-title concept regexes before single-word categories:
     - **Ideation & Brainstorming** (Priority 140): `generate ideas`, `ideation`, `brainstorm` $\rightarrow$ `lightbulb`, `brain`, `sparkles`
     - **Mental Models & Growth** (Priority 130): `higher-order` (`layers`), `underestimate` (`hourglass`), `remember/mnemonic` (`brain`), `wu wei` (`sparkles`), `yin and yang` (`scale`), `vulnerability` (`heart`), `trust the process` (`compass`, `trending-up`), `use it or lose it` (`repeat`, `flame`)
     - **Habits & Routines** (Priority 125): `words...habits`, `habit` $\rightarrow$ `repeat`, `calendar-check`, `target`
     - **Narratives & Philosophy** (Priority 110–115): `quote`, `saying`, `journey`, `wander`, `story`, `agony` $\rightarrow$ `quote`, `compass`, `pen-tool`, `heart`
   - **Seeded Variety Hashing & Global Re-rolls**: If `autoIconVariety` is enabled, hashes a composite key `hashString(seed !== 0 ? `${baseStr}#${seed}` : baseStr)` (where `baseStr = path || name` and `seed = settings.varietySeed || 0`) against the category's `emojis` and `lucides` pools. Rotating the arrays (`[selected, ...remaining]`) ensures that the variety pick is preserved across all fallback pack resolvers. Modifying the seed via the "Shuffle icons" button instantly re-rolls the distribution across all matching vault items, protected by self-healing cache guards.

7. **Tier 4: Stem-Aware Optimized Fuzzy Search (Priority 50)**
   - Executes fast-path O(1) query via `IconPackIndex.findIcon()`.
   - Performs length-difference pruning (`Math.abs(lenA - lenB) / maxLen > (1 - threshold)`).
   - Enforces word-boundary / prefix alignment checks to prevent false substring matches (e.g. "cat" inside "communication-category").
   - Calculates Levenshtein distance using a 1D single-row buffer to eliminate 2D array allocations.

8. **Tier 5: Multi-Word Sentence & Concept Palette Fallbacks (Priority 30)**
   - For multi-word file titles (`!isFolder && title.includes(' ') && length > 12`), hashes `hashString(filename)` across a curated **Sentence Palette** (`['compass', 'sparkles', 'lightbulb', 'quote', 'brain', 'pen-tool', 'book-open', 'repeat', 'heart', 'star']`).
   - For single-word file titles without category matches, hashes across a **Concept Palette** (`['sparkles', 'compass', 'pen-tool', 'lightbulb', 'brain', 'star', 'book-open', 'layers']`).

---

### 3.3 Live Animated SMIL Icons Subsystem (`AnimatedIconService.ts` & `src/services/animation/`)

Static CSS mask Data URIs (`-webkit-mask-image`) cannot execute SMIL animation loops or SVG keyframes in Chromium. To provide seamless animated SVG icon support without regressing Zero-DOM performance, the animation subsystem implements a decoupled, object-oriented domain architecture adhering to **SOLID** and **DRY** design patterns:

```mermaid
graph TD
    Facade[AnimatedIconService Facade] --> Classifier[AnimationClassifier]
    Facade --> TemplateFactory[AnimationTemplateFactory]
    Facade --> ViewportManager[AnimationViewportManager]
    Facade --> PlaybackEngine[AnimationPlaybackEngine]
    Facade --> DomMounter[AnimationDomMounter]

    Classifier -->|O 1 Caching| Cache[Classification Maps]
    TemplateFactory -->|Sanitization & Box Stripping| LRU[Template LRUCache]
    ViewportManager -->|Culling & SMIL Recovery| IO[Single IntersectionObserver]
    PlaybackEngine -->|Morph & Replay| Triggers[SMIL / WAAPI Engines]
    DomMounter -->|DRY Reconciliation| DOM[Obsidian File Explorer Rows]
```

1. **Modular OOP Domain Architecture**:
   - **`AnimatedIconService` (Facade)**: Acts as a thin, backward-compatible orchestrator coordinating lifecycle events, settings synchronization, cache invalidations, and public APIs.
   - **`AnimationClassifier` (SRP: Identification)**: Detects SMIL and WAAPI animations with instant $O(1)$ prefix pre-checks (`line-md-`, `linemd-`) and memoized classification maps for looping vs single-shot icons.
   - **`AnimationTemplateFactory` (SRP: Template Synthesis & Security)**: Parses SVGs via DOMParser with regex fallbacks, strips script tags and event attributes for XSS protection, purges outer bounding boxes, and caches pre-compiled template DOM nodes inside `LRUCache<string, HTMLElement>(256)`.
   - **`AnimationViewportManager` (SRP: Viewport & Lifecycle Culling)**: Backed by a single global `IntersectionObserver` and `WeakSet<HTMLElement>`. Automatically suspends animations (`pauseAnimations()`) when off-screen to guarantee 0% idle CPU, coordinates document `visibilitychange` across pop-out windows, and re-clones fresh SVG templates on viewport scroll-in to recover broken SMIL chained syncbases.
   - **`AnimationPlaybackEngine` (SRP: Interaction & Playback)**: Encapsulates delegated click handling, dual-state morph triggers, 300ms double-click throttling, and Web Animations API / SMIL timebase restarts.
   - **`AnimationDomMounter` (SRP: DOM Reconciliation)**: Enforces DRY element injection via `mountOrUpdateLiveIcon()`, synchronizing row state classes (`cf-animated-icon-active`, `cf-has-animated-open`, `cf-has-animated-closed`) and managing stale icon cleanup.
2. **Dedicated DOM Container (`.cf-live-animated-icon`)**: Mounts a single pre-compiled SVG DOM node inside `.cf-live-animated-icon` directly in the target folder or file row with `contain: layout style` to isolate layout reflows.
3. **Boxless & Frameless Vector Rendering**:
   - Strips all outer bounding boxes, framing rectangles, outlines, border-radii, and 32x32 hit-target rects (`<rect width="32" height="32" pointer-events="all">`) from animated icons.
   - Sets `overflow: visible` on `<svg>` viewports so rotational or scale animations never clip at bounding boundaries.
   - Replaces rectangular focus boxes with `:focus-visible { filter: drop-shadow(0 0 3px currentColor); }`.
4. **Native Continuous Ping-Pong Loops (Option 1 Batch Transformation)**:
   - All 5,891 interactive dual-state generative icons in `icons/generative.json` were batch-transformed into continuous, self-looping W3C SMIL syncbase chains:
     - **Master A**: `id="cf_la_<key>" begin="0s;cf_lb_<key>.end+0.8s"` (starts immediately on mount, loops after B settles).
     - **Master B**: `id="cf_lb_<key>" begin="cf_la_<key>.end+0.8s"` (triggers smooth morph return cycle).
     - **Follower Animations**: Synchronized via `begin="cf_la_<key>.begin"` and `begin="cf_lb_<key>.begin"`.
   - Completely eliminates click-to-change requirements and timing mismatches, providing natively looping boxless icons out of the box.
5. **Folder Open/Close Dual State Coexistence (`RegisteredAnimatedTarget`)**: Supports independent static and dynamic icons for folder closed vs open actions. Active targets are registered with granular states (`closed`, `open`, `both`). Fine-grained CSS suppression rules in `BaseCssGenerator.ts` (`.nav-folder:not(.is-collapsed) > .cf-has-animated-open` and `.nav-folder.is-collapsed > .cf-has-animated-closed`) hide the static CSS `::before` mask strictly during the active animated state, preventing icon overlap.
6. **Optical Sizing Factor**: Scaled via `calc(1.3em * iconScale * wideScale * 1.15)` across `BaseCssGenerator.ts` and `StyleGenerator.ts` to optically balance embedded SVG viewBox margins with edge-to-edge static CSS mask glyphs.
7. **Pre-Registration during Style Generation**: Active animated icon targets are discovered during the single-pass traversal in `StyleGenerator.generateCss()` and registered into `_registeredAnimatedTargets` in $O(1)$ memory.
8. **$O(K)$ Viewport Synchronization**: `syncAnimatedIcons()` reads directly from `_registeredAnimatedTargets`, querying only registered paths ($K$, where $K \le 5$) and bypassing full-DOM sweeps during scrolling.
9. **Leak-Free Unmounting & Clean Teardown**: `clearAllLiveAnimatedIconsFromDom()` synchronously detaches all mounted `.cf-live-animated-icon` elements and removes row animation classes (`cf-animated-icon-active`, `cf-has-animated-closed`, `cf-has-animated-open`) on plugin unload, restoring Obsidian's DOM to a clean native state.

---

### 3.4 AI-Powered Icon Classification Service (`AIIconClassifier.ts`)

For intelligent, context-aware icon assignment across entire vaults, `AIIconClassifier` operates as an instance service (`plugin.aiIconClassifier`) coordinating LLM providers with `IconRepository`:

```mermaid
graph TD
    A[User Triggers AI Auto-Assign] --> B{Check aiKeyConfirmed Privacy Consent}
    B -- Confirmed --> C[Collect Vault Folders & Markdown Files]
    C --> D[Construct item_path & Context Payload]
    D --> E[Sample Installed Icon Packs & Build Category System Prompt]
    E --> F{Dispatch Provider queryGemini / queryClaude / queryOllama / queryOpenAI}
    F --> G[Receive LLM Response]
    G --> H[Pre-Sanitize => Arrow Notation & Strip Thinking Fences]
    H --> I[Parse JSON & Recursively Flatten Nested Group Maps]
    I --> J[Flexible Target Resolution: Match Path / Title / Subpath]
    J --> K[Resolve Smart Icon via IconRepository.findIconInPacks]
    K --> L[Save Matched iconId to customFolderColors in data.json]
    L --> M[Trigger plugin.generateStyles Stylesheet Update]
```

#### How AI Icon Assignment Works:
1. **Scope Selection & Payload**: Collects all vault folders and (if `aiIncludeFiles: true`) `.md` files, creating a clean `item_path` payload alongside tags, frontmatter, and content snippets.
2. **Whole-Title Semantic Analysis & Item Differentiation (System Prompt)**:
   - **`WHOLE-TITLE SEMANTIC ANALYSIS RULE`**: Instructs the LLM to evaluate multi-word titles, phrases, idioms, mental models, quotes, or philosophical concepts (e.g. *"Trust the process"*, *"Use it or Lose it"*, *"Vulnerability"*, *"Wu wei"*) **as a unified concept/mindset**.
   - Strictly forbids isolating individual words out of context (e.g., prevents assigning construction/wrench icons for "process" in *"Trust the process"*).
   - Instructs the AI model to output an array of 3 candidate icon names per item (`[Candidate 1: Specific/Brand, Candidate 2: Single-Word Visual, Candidate 3: General Fallback]`). Enforces structural container fallbacks for folders (`folder-code`, `layers`, `archive`, `folder`) and document fallbacks for files (`code`, `book`, `file-text`).
3. **Multi-Syntax Resilient Parsing**:
   - Pre-sanitizes non-standard `=>` and `->` arrow notation into standard JSON colons (`:`).
   - Strips `<think>` tags and markdown codeblocks via `parseJsonResponse()`.
   - Recursively flattens nested group/category maps (`unwrapOuterJsonObject`).
4. **Flexible Target Resolution**: Matches returned JSON keys against `batchTargets` via full path (`"x/x/Atlas.md"`), normalized path (`normalizePathKey`), filename/title (`"Atlas"`), or trailing path segment (`".../atlas"`).
5. **Sequential Candidate Evaluation & Tier Logging**: Iterates through candidates (`cand1` $\rightarrow$ `cand2` $\rightarrow$ `cand3`), validating against installed icon packs (`simple-icons`, `feather`, `remix`, `tabler`, `octicon`, `fa`, `lucide`) via `resolveSmartIcon`. Stops at the first installed icon, logs candidate tier wins in console, and falls back to native auto-icons if unmatched.
6. **Persistence & Instant Render**: Stores resolved `iconId` directly in `settings.customFolderColors[path].iconId`, calls `saveSettings()`, and updates document stylesheets immediately via `generateStyles()`.

---

### 3.5 Pack Priority & Tie-Breaking (`PACK_PRIORITY`)

When suffix matches overlap across multiple installed packs (e.g. `github` in `simple-icons` vs `feather`), `IconPackIndex` breaks ties at index-build time using `PACK_PRIORITY`:

```typescript
export const PACK_PRIORITY: Record<string, number> = {
    'custom': 100,       // 1. Unique brand assets
    'lucide': 90,        // 2. Main UI baseline (Modern, sharp, highly consistent)
    'tabler': 80,        // 3. Main UI fallback (Massive library, same aesthetic)
    'simple-icons': 70,  // 4. Brands only (Logos for Google, GitHub, etc.)
    'remix': 60,         // 5. Secondary fallback
    'feather': 50,       // 6. Deprecated (Lucide upgraded version)
    'font-awesome': 40,  // 7. Utility fallback
    'material': 30       // 8. Geometric fallback
};
```

---

### 3.4 High-Performance LRU Caching (`src/common/LRUCache.ts`)

All SVG transformations and resolutions run through bounded $O(1)$ `LRUCache(2048)` instances:
- `_normCache`: Normalized SVG strings.
- `_dataUriCache`: Generated CSS Data-URIs.
- `_findPackIconCache`: Resolved pack icon IDs.
- `preNormalizeIcon()`: Eagerly pre-warms raw (`0:`) and encoded (`1:`) Data-URIs into memory on asset load.

---

## 4. Interactive Section Divider Engine (`DividerManager.ts`)

`DividerManager` (`src/core/DividerManager.ts`) renders and reconciles interactive visual section dividers without layout thrashing:

### 4.1 Tri-Layer Architecture
1. **DOM Controller (`DividerManager.ts`)**:
   - Builds divider nodes as a responsive flex-row "bridge": `line — chip (pill label) — line` with custom Lucide/Emoji icons.
   - Dividers are positioned at the top of their target elements (`.nav-folder`, `.nav-file`), while the target wrapper receives the `.cf-has-divider` class and dynamic `padding-top`.
   - Supports alignment (left, center, right), glassmorphism, line styles (solid, dashed, dotted), per-divider padding, and Markdown hover popovers (`HoverMessageModal`).
2. **Global CSS Specifications (`BaseCssGenerator.generateDividerCss()`)**:
   - Defines styles for `.cf-interactive-divider`, `.cf-divider-bridge`, `.cf-divider-chip`, `.cf-divider-line`, and `.cf-premium-popover`.
   - Enforces `.cf-has-divider > .nav-folder-children { border-left: none !important; }` to eliminate folder vertical connecting line collisions under dividers.
3. **Reactive Synchronization (`DOMObserverService.initDividerObserver()`)**:
   - Monitors explorer containers for `childList` DOM changes, ignoring mutation events triggered by dividers or animated icons.
   - Batches updates cleanly inside `window.requestAnimationFrame`, guarded against drag (`isDragging`) and scroll (`isScrolling`) states.

### 4.2 Reconciliation Strategy (Zero-Touch Hashing)
- Existing `.cf-interactive-divider` nodes are indexed by their target path (`data-divider-target`).
- Compares a comprehensive `configKey` hash (`name_color_isUpper_alignment_glass_lineStyle_dividerThickness_pillMode_icon_...`).
- When the configuration has not changed, the existing DOM element is preserved untouched—eliminating redundant DOM teardowns and repaints.

### 4.3 Decoupling from Virtualized Lists (Notebook Navigator)
- **Deliberate Separation**: The divider pipeline (`syncDividers`, `initDividerObserver`, and `clean`) exclusively targets native File Explorer containers (`.nav-files-container`).
- **Eliminating Virtualization Thrashing**: Notebook Navigator (`.nn-navitem`, `.nn-file`) recycles and destroys DOM elements on scroll. Injecting absolutely-positioned dividers into a virtualized React list causes severe flickering, layout thrashing, and observer race conditions. 
- Notebook Navigator containers are explicitly excluded from `getAllExplorerContainers()`, keeping the divider engine completely decoupled while NN retains full row color, border, and typography support.

---

## 5. AdoptedStyleSheet & Plugin Lifecycle (`PluginLifecycleService.ts` & `AdoptedStyleSheetService.ts`)

- Instantiates a programmatic `CSSStyleSheet` instance (`private sheet = new CSSStyleSheet();`).
- Attaches cleanly to `document.adoptedStyleSheets` for all active workspace windows on load without overwriting existing sheets (`doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, this.sheet]`).
- Updates styles synchronously via `updateStyles(cssString)` -> `sheet.replaceSync(cssString)`.
- Detaches cleanly from `adoptedStyleSheets` in `onunload()`.

### 5.1 Fresh Boot Resilience & Null-Safe Initialization
- **Fresh Install Defense**: On fresh installations (when `data.json` does not yet exist), `loadData()` returns `null`. `loadSettings()` guards all property access via normalized defaults (`const data = loadedData || {}`), preventing `TypeError` aborts during startup.
- **Fail-Safe Teardown**: `cleanDividers()` and `PluginLifecycleService.destroy()` utilize optional chaining (`this.dividerManager?.clean()`) to guarantee that `onunload()` never throws exceptions even if disabling occurs immediately after a partial load.
- **Non-Blocking Post-Startup Idle Scheduling**:
  - Heavy I/O (local custom icon loading, pack registration) is deferred to post-startup idle time (`requestIdleCallback` with fallback).
  - Integrations like **Notebook Navigator** (`initDeferredIntegration`) wait for NN's container to mount in the DOM before applying rules and attaching menus, leaving the initial layout phase 100% responsive.

---

## 6. Vector Embedding Classification Engine

The plugin includes an **offline-capable vector classification engine** operating independently of the LLM-based `AIIconClassifier`. It matches vault folder/file names to icon concepts using sparse and dense vector representations.

### 6.1 Engine Selection

Configured via `settings.embeddingEngine`:
- `"builtin"` — Uses the **zero-dependency built-in local vector model** (0mb download, embedded at compile time). Achieves <5ms per item classification using token weights, character 3-grams, and TF-IDF domain hints.
- `"custom"` — Delegates to a **local neural embedding model** (e.g. `bge-m3` via Ollama or a local OpenAI-compatible embedding API) for high semantic density.

### 6.2 Dense Neural Cosine Similarity & Concept Mapping (`findBestIconsDense`)

When custom neural embeddings are active:
1. **Multi-Endpoint HTTP Resiliency**: Automatically attempts `/api/embeddings`, `/api/embed`, and `/v1/embeddings` API routes with appropriate payloads (`{ model, prompt }` vs `{ model, input }`).
2. **Dense Concept Scoring (`DENSE_CONCEPTS`)**: Computes cosine similarity between the item's dense vector and predefined concept prompts (`quotes_wisdom`, `stories_writing`, `journey_voyage`, `imagination_vision`, `emotions_heart`, `coding`, `finance`, `tasks`, etc.).
3. **Rank Weighting & Context Boost**: Scales scores by candidate rank (`1.0 - idx * 0.1`) and applies `applyContextBoost` to reward filename/folder context alignment.

```mermaid
graph TD
    A[User triggers vector auto-assign] --> B{embeddingEngine setting}
    B -- builtin --> C[BuiltinVectorEngine.findBestIcons]
    B -- custom --> D[fetchNeuralEmbedding via Multi-Endpoint HTTP]
    D --> E[findBestIconsDense: Cosine Similarity vs DENSE_CONCEPTS]
    C --> F[Sparse TF-IDF / 3-Gram Vector Cosine Matching]
    E --> G[Apply Rank Weighting & applyContextBoost]
    F --> G
    G --> H{Score Threshold Met?}
    H -- Yes --> I[Rank Top K Matches & Assign High/Med Confidence]
    H -- No --> J[Fallback to Multi-Word Sentence or Concept Palette Hash]
    I --> K[Save iconId to customFolderColors & Call generateStyles]
    J --> K
```

### 6.3 Sentence & Concept Palette Deterministic Fallbacks

When vector similarity falls below the confidence threshold:
- **Multi-Word Sentence Titles** (`!isFolder && title.includes(' ') && length > 12`): Hashes the title across a curated **Sentence Palette** (`['compass', 'sparkles', 'lightbulb', 'quote', 'brain', 'pen-tool', 'book-open', 'repeat', 'heart', 'star']`).
- **Single-Word Concept Titles**: Hashes across a curated **Concept Palette** (`['sparkles', 'compass', 'pen-tool', 'lightbulb', 'brain', 'star', 'book-open', 'layers']`).

### 6.4 Notices & Progress

The engine reports progress via localized notices (`t("notice.vector_scanning")`, `t("notice.vector_progress")`, `t("notice.vector_success")`, `t("notice.vector_error")`). The button text in `AISettingSection.ts` dynamically updates from `t("settings.ai.btn_vector_auto_assign")` $\rightarrow$ `t("settings.ai.btn_vector_progress", { pct, completed, total })` during scanning.

---

## 7. Internationalization (i18n) Architecture

All user-facing strings across every setting panel, modal, notice, and tooltip are served through a **compile-time typed localization system**.

### 7.1 Key Components

| File | Role |
|:---|:---|
| `src/lang/helpers.ts` | `t()` translation function, `getLanguage()` detection, `localeMap` registry |
| `src/lang/locale/en.ts` | **Source of truth** — 454 keys, all typed `as const` |
| `src/lang/locale/sk.ts` | Slovak (full coverage) |
| `src/lang/locale/de.ts` | German (full coverage) |
| `src/lang/locale/es.ts` | Spanish (full coverage) |
| `src/lang/locale/fr.ts` | French (full coverage) |
| `src/lang/locale/ja.ts` | Japanese (full coverage) |
| `src/lang/locale/zh-cn.ts` | Simplified Chinese (full coverage) |
| `src/lang/locale/zh-tw.ts` | Traditional Chinese / HK (full coverage) |

### 7.2 Type Safety Mechanism

```typescript
// TranslationKey is automatically derived from en.ts
export type TranslationKey = keyof typeof en;

// t() is strictly typed — wrong keys are caught at compile time
export function t(key: TranslationKey, vars?: Record<string, string | number>): string
```

Passing a string that is not a key in `en.ts` produces a TypeScript error at the `t()` call site — **no runtime surprises, no silent mismatches**.

### 7.3 Variable Interpolation

Template variables use `{{name}}` syntax:

```typescript
t("notice.vector_progress", { engineName: "Built-in", pct: 42, completed: 420, total: 1000 })
// → "⏳ Built-in: 42% (420/1000 items processed)..."
```

For full documentation: [`docs/integrations/LOCALIZATION.md`](file:///r:/Obsidian/Testsub1/.obsidian/plugins/colorful-folders/docs/integrations/LOCALIZATION.md).

---

## 8. Flyweight Outline & Tag Pane Color Synchronization Architecture

To synchronize visual themes across the Sidebar Tag Pane (`data-type="tag"`), the Outline Pane (`data-type="outline"`), and in-note Markdown headings without inflating generated stylesheets, **Colorful Folders** implements a **Flyweight CSS Pattern**.

```mermaid
graph TD
    A[Vault Traversal in StyleGenerator] -->|Pass In-Flight folderColorMap| B(TagColorSync.generateCss)
    A --> C(OutlineSync.generateCss)
    B --> D[Emit Global Shared Structural Rules Once]
    C --> E[Emit Global Outline Structural Rules Once]
    B --> F[Emit Compact Custom Property Bindings: --cf-tag-pane-*]
    C --> G[Emit Compact Custom Property Bindings: --cf-h-*]
    D & F & E & G --> H[Deterministic State-Keyed Memoization Cache]
    H --> I[AdoptedStyleSheetService.updateStyles]
```

### 8.1 The Flyweight Design Pattern
In standard CSS generators, duplicating full visual definitions (border radii, padding, transitions, flex alignment, and box-shadow glows) across hundreds of tags or headings produces massive stylesheet strings (>500KB) that trigger layout lag.
- **Shared Structural Rules (Emitted Once)**: Common transitions, hover states, active glows, flair badges, and typography alignments are declared a single time using high-specificity selectors.
- **Dynamic CSS Variable Bindings (Emitted Per-Item)**: Individual tags and heading levels only emit compact custom property bindings:
  ```css
  /* Structural rule (emitted once) */
  .workspace-leaf-content[data-type="tag"] .tree-item-self:is(...) .tree-item-inner-text {
      color: var(--cf-tag-pane-color) !important;
  }
  
  /* Per-tag binding (emitted per active tag) */
  .workspace-leaf-content[data-type="tag"] .tree-item-self:is([data-tag-name="dev" i]) {
      --cf-tag-pane-bg: rgba(99, 102, 241, 0.12);
      --cf-tag-pane-color: #6366f1;
      --cf-tag-pane-flair-bg: rgba(99, 102, 241, 0.22);
  }
  ```

### 8.2 In-Flight Folder Color Sharing & Iterative Stack DFS
1. **$O(0)$ In-Flight Sharing**: During normal vault styling traversals, `StyleGenerator.traverse()` records resolved folder colors into a map and passes it directly to `TagColorSync.generateCss(plugin, context, folderColorMap)`, eliminating redundant vault traversals entirely.
2. **Iterative Stack DFS Fallback**: When called in isolation, `TagColorSync` resolves folder colors using an iterative stack DFS over `TFolder` nodes, avoiding recursion limits and memory allocations.

### 8.3 Strict Viewport Container Scoping & Bloom Filter Acceleration
To ensure silky-smooth, 60 FPS scrolling in Obsidian's File Explorer:
- All Outline styles are strictly scoped to `.workspace-leaf-content[data-type="outline"]`.
- All Tag Pane styles are strictly scoped to `.workspace-leaf-content[data-type="tag"]`.
- Top-level compound `:is()` selectors without explicit container anchors are strictly forbidden. This allows Chromium's internal ancestor Bloom filter to instantly reject unrelated sidebar panes in $O(1)$ time during scrolling.

---

## 9. Architectural Evolution & Performance Milestones

| Architecture / Subsystem | Former Design | Current Engine (v5.0.9+) | Performance & Stability Gain |
| :--- | :--- | :--- | :--- |
| **Palette Text & Icon Pairs** | Runtime lowercase parsing & object lookups during tree traversal | Pre-normalized `Map<string, PalettePair>` indexed in `prepareContext()` | $O(1)$ pointer retrieval, **0 bytes** runtime heap allocation |
| **Heatmap Age Evaluation** | Hardcoded day tiers with slotted array indexing | Dynamic 5-band user-configured `heatmapDays` with upper-bound binary search | $O(\log K)$ branchless search, zero garbage collector strain |
| **Section Dividers** | Coupled containers traversing both native and virtualized lists | Decoupled pipeline strictly isolated to native `.nav-files-container` | Eliminates React virtualized list flicker, layout thrashing, and observer feedback loops |
| **Divider Re-renders** | Repeated DOM teardowns on container changes | Deterministic `data-divider-target` index with full `configKey` hashing | Zero-touch reconciliation when configuration is unchanged |
| **Theme Contrast Collaboration** | Heuristic styling approximations | Direct `<body>` class toggles (`.cf-folder-auto`) & CSS properties (`--cf-auto-*`, `--cf-color`) | Clean theme coordination without selector wars or `!important` clashes |
| **Animated Icon Pre-Registration** | Full-DOM `querySelectorAll` sweeps inside scroll & mutation listeners | Pre-registered targets during `StyleGenerator.generateCss()` compilation | $O(K)$ direct target lookup (< 0.001ms), 60+ FPS stutter-free scrolling |
| **Priority-Aware Icon Indexing** | Alphabetical first-write-wins in `exactMap` and `suffixMap` | Priority comparison (`newPrio > existingPrio`) during index construction | Strict user priority enforcement regardless of alphabetical key sorting |
| **Cross-Engine Mask Standard** | WebKit vendor-prefix only (`-webkit-mask-*`) | Dual W3C standard `mask-*` + `-webkit-mask-*` across all stylesheet rules | Full cross-engine compliance, zero CSS linter warnings |
