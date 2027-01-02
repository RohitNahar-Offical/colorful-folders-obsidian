# 🗄️ Data and Schema

This document defines how **Colorful Folders** stores and resolves its state. Persistent settings and folder rules live in `data.json`, while downloaded icon packs and custom SVG definitions are stored as modular JSON asset files under `.obsidian/plugins/colorful-folders/icons/`.

---

## 1. `ColorfulFoldersSettings` (Global Config)

Representing the `data.json` structure. Defined in `src/common/types.ts`.

> [!NOTE]
> **Lightweight `data.json` Design (v5.0.1+):** `customIcons` inside `data.json` is kept empty (`{}`) to keep `data.json` lightweight (~5KB) and prevent WebDAV / Obsidian Sync conflicts or state resets. On startup, legacy `customIcons` entries in `data.json` are automatically migrated into local JSON files (`.obsidian/plugins/colorful-folders/icons/custom-icons.json`).

| Key | Type | Description |
| :--- | :--- | :--- |
| **Visual Palette** | | |
| `paletteLight` | `string` | Active palette name for Light Mode. |
| `paletteDark` | `string` | Active palette name for Dark Mode. |
| `palette` | `string` | Legacy active palette name. |
| `customPalette` | `string` | Comma-separated hex list for the "Custom" palette mode. |
| `colorMode` | `string` | `cycle` (sequential), `hierarchy` (by depth level), `monochromatic` (fixed root color), or `heatmap` (by age). |
| `fileColorMode` | `string` | `folder_scope`, `parent`, `hierarchy`, `sequential`, `mixed` (name hash), or `none`. |
| `cycleOffset` | `number` | Shifts the starting point of the color cycle. |
| **Opacity & Accents** | | |
| `rootOpacity` | `number` | Starting opacity for depth-0 folder title backgrounds. Default: `0.50`. Used as the base for the depth progression formula. |
| `subfolderOpacity` | `number` | Starting opacity for depth-1 folder backgrounds; each deeper level subtracts `0.08` (see §5b). Default: `0.40`. Published to themes as `--cf-subfolder-opacity` on `<body>`. |
| `tintOpacity` | `number` | Minimum opacity for `.nav-folder-children` container tints. Default: `0.028`. Floored to `0.12` at depth-0 and `0.05` at deeper levels. |
| `rootTintOpacity` | `number` | Specific tint transparency for root folders. |
| `fileBackgroundOpacity` | `number` | Transparency for file background highlights. |
| `globalBackgroundColor` | `string` | Forces a specific hex/color across all items if set. |
| `glassmorphism` | `boolean` | Toggles glassmorphism effect (frosted glass). |
| **Radiant Path & Active Highlighting** | | |
| `activeGlow` | `boolean` | Applies a luminous box-shadow and gradient sheen to the active item. |
| `pathLineThickness` | `number` | Dynamic stroke width for Radiant Path indentation lines and active highlights. Default: `3`. |
| `useCustomActiveColor` | `boolean` | Enables the UI-driven active file color picker. |
| `customActiveBg` | `string` | User-defined background for the active file. |
| `customActiveText` | `string` | User-defined text color for the active file. |
| **Auto-Icons & Scaling** | | |
| `autoIcons` | `boolean` | Automatically assigns icons based on folder/file names. |
| `autoIconVariety` | `boolean` | Assigns different icons to items within the same category. |
| `wideAutoIcons` | `boolean` | Prefers Lucide icons over emojis for automatic assignment. |
| `customIconRules` | `string` | Custom user rule string (`pattern = icon [@priority] [::target] [::mode]`), where target is `folders`, `files`, or `all` and mode is `contains`, `exact`, `starts_with`, `ends_with`, or `regex` (e.g. `Work = lucide-briefcase @90 ::folders ::exact`). Parsed and evaluated via `IconRuleSet`. |
| `iconScale` | `number` | Multiplier for all folder/file icons. |
| `customIcons` | `Record<string, string>` | Legacy setting map — kept `{}` in `data.json` (migrated to `.obsidian/plugins/colorful-folders/icons/`). |
| `iconDebugMode` | `boolean` | Enables debug logging for icon selection logic. |
| **Typography & Structure** | | |
| `rootStyle` | `string` | `translucent` or `solid` design for root folders. |
| `rainbowRootText` | `boolean` | Applies horizontal rainbow gradients to root folder text. |
| `rainbowRootBgTransparent`| `boolean` | Removes root background box when rainbow text is active. |
| `showItemCounters` | `boolean` | Displays recursive item counts next to folders. |
| `autoColorFiles` | `boolean` | Automatically assigns colors to files based on parent or name. |
| `wrapMetadata` | `boolean` | Wraps file metadata to ensure readability. |
| **Section Dividers** | | |
| `showFileDivider` | `boolean` | Toggles the dedicated files separator in folders. |
| `fileDividerText` | `string` | Text label for the files section divider. |
| `dividerThickness` | `number` | Stroke width for section divider lines. |
| `dividerSpacing` | `number` | Vertical padding above/below dividers. |
| `dividerLineStyle` | `string` | `solid`, `dashed`, or `dotted`. |
| `separatorColor` | `string` | Custom color applied to the section separators. |
| `dividerLinePadding` | `number` | General gap between line and text. |
| `dividerLinePaddingLeft` | `number` | Gap between line and text (Left). |
| `dividerLinePaddingRight` | `number` | Gap between line and text (Right). |
| `dividerPillMode` | `boolean` | Enables/Disables the "Modern Pill" design wrapper. |
| `dividerPillColor` | `string` | Universal background color for all divider pills. |
| `dividerIconPosition` | `string` | Universal position for divider icons (`left`, `right`, or `both`). |
| **Palette Pairs, Heatmap & Auto Contrast** | | |
| `palettePairs` | `Record<string, { text?: string; icon?: string; auto?: boolean }>` | Text and icon color per palette color, keyed by lowercase hex. `auto: true` (or unset) leaves text and icon to the theme. |
| `heatmapDays` | `number[]` | Five increasing age limits in days where each heatmap color band ends. Default: `[1, 3, 7, 15, 30]`. Applies to every palette. |
| `cfAutoContrast` | `boolean` | Adds `cf-folder-auto` to `<body>` so a theme can pick readable text and icon colors. Default: `true`. |
| `cfAutoSteps` | `number` | Published as `--cf-auto-steps`: how far auto contrast shifts a color, in palette steps of 0.1 lightness. Default: `3`. |
| `cfAutoSnap` | `boolean` | Adds `cf-folder-auto-snap` to `<body>`: a shift past the end becomes pure white or black. Default: `true`. |
| `cfAutoTolerance` | `number` | Published as `--cf-auto-tolerance`: with snap on, a shift within this many percent of white or black goes all the way. Default: `0`. |
| **Row Layout (Notebook Navigator)** | | |
| `nnRowBorder` | `number` | Width of the colored left border on Notebook Navigator rows. `-1` = automatic, `0` = none. Default: `-1`. |
| `rowSpacing` | `number` | Gap below and beside each colored Notebook Navigator row, in px. Default: `2`. |
| `folderTextWeight` | `number` | Font weight of colored folder names (core File Explorer and Notebook Navigator). Default: `800`. |
| **Integrations** | | |
| `notebookNavigatorSupport` | `boolean` | Enables styling for Notebook Navigator items. |
| `notebookNavigatorFileBackground` | `boolean` | Applies background colors to NN file items. |
| `notebookNavigatorOutlineOnly` | `boolean` | Force outline-only mode specifically for NN items. |
| `notebookNavigatorIconScale` | `number` | Independent icon scale multiplier strictly for NN items. |
| `enableStaircaseHack` | `boolean` | Enables the Staircase style stripper to prevent virtualized list indentation drift. |
| `graphColorSync` | `boolean` | Syncs assigned folder colors to Graph View nodes. |
| `tagSyncEnabled` | `boolean` | Enables syncing folder colors to their respective tags in Live Preview and Reading View. |
| `tagSyncMatchFolders` | `boolean` | Auto-syncs tags that perfectly match a styled folder name. |
| `tagPaneSyncEnabled` | `boolean` | Synchronizes sidebar Tag Pane items with folder colors or custom rules. |
| `tagSyncRules` | `string` | Custom line-by-line mapping rules (`#tag = /path` or `#tag = #hex`). |
| `outlineSyncEnabled` | `boolean` | Synchronizes Outline Pane table of contents heading items with active palette colors. |
| `noteHeadingsSyncEnabled` | `boolean` | Synchronizes in-note H1–H6 Markdown rendered and Live Preview editor headings with active palette colors. |
| **AI Icon Classification** | | |
| `aiProvider` | `'ollama' \| 'custom'` | Selected provider (`ollama` or `custom` OpenAI-compatible endpoint). |
| `aiApiKey` | `string` | User API Key for custom OpenAI-compatible LLM endpoints. |
| `aiModelName` | `string` | Target LLM model name (e.g. `gemini-2.5-flash`, `gpt-4o-mini`). |
| `aiOllamaEndpoint` | `string` | Base URL for local Ollama service (`http://localhost:11434`). |
| `aiCustomEndpoint` | `string` | Custom OpenAI-compatible API endpoint URL. |
| `aiKeyConfirmed` | `boolean` | Privacy confirmation modal consent flag. |
| `aiIncludeFiles` | `boolean` | Enables AI classification for `.md` note files in addition to folders. |
| `aiSkipUnchanged` | `boolean` | Defaults to `true`. Reuses AI icons when provider, model, and `aiMtime` / `aiHash` match. |
| `aiIncludeContentContext` | `boolean` | When true, AI reads file content snippets, tags, and frontmatter for richer context. |
| **Vector Embedding Engine** | | |
| `embeddingEngine` | `'builtin' \| 'custom'` | `"builtin"` (zero-dependency local vector model) or `"custom"` (Ollama / local API). |
| `embeddingCustomModel` | `string` | Model name for the custom embedding engine (e.g. `bge-m3`, `nomic-embed-text`). |
| `embeddingCustomEndpoint` | `string` | Base URL for the custom local embedding API endpoint. |
| `embeddingDimensions` | `number` | Optional target dimension for capability-gated Matryoshka prefix slicing + L2 renormalization (`0`/unset = model native). |
| `embeddingQuantization` | `'float32' \| 'int8' \| 'bit'` | Optional stored concept vector quantization mode (defaults to `'float32'`; `'int8'` ~4x smaller, `'bit'` ~32x smaller with Float32 top-K rerank). |
| `embeddingTimeoutMs` | `number` | Optional request timeout in milliseconds for neural embedding calls (default `4000`). |
| `embeddingMatryoshkaModels` | `string[]` | Optional allow-list of additional model names certified for Matryoshka slicing (built-in patterns include `nomic-embed`, `mxbai-embed`, `qwen3-embedding`, `text-embedding-3`, `jina-embeddings-v3`, `snowflake-arctic-embed`, `gte-*`, `embeddinggemma`). |
| `embeddingPrefixTemplate` | `string` | Optional asymmetric query/anchor prompt preset (`'noop'` default, `'auto'`, `'nomic'`, `'e5'`, `'qwen3'`, `'bge'`, `'embeddinggemma'`). |
| `embeddingQueryPrefix` | `string` | Optional custom query prompt prefix (overrides preset when set). |
| `embeddingAnchorPrefix` | `string` | Optional custom anchor prompt prefix (overrides preset when set). |
| `embeddingMinConfidence` | `number` | Optional minimum pooled similarity before abstaining to Mode 1 fallback (default `0.15`). |
| `embeddingMarginThreshold` | `number` | Optional `top1 - top2` score margin threshold gating disambiguation and optional tie-breaker callbacks (default `0.06`). |

> [!NOTE]
> **Multi-Prototype `CONCEPT_ANCHORS` & Cache-Namespace Hygiene:** The 47 built-in concept keys remain stable and are backed by `CONCEPT_ANCHORS` (`src/integrations/conceptAnchors.ts`) containing 5 positive exemplars, 3 hard negatives, 3–6 curated icons, and lightweight affinity tags per concept. All concept prototypes and query vectors remain strictly **in-memory** (zero `data.json` vector bloat). Every in-memory cache/namespace key incorporates `templateVersion`, `conceptSetVersion`, `anchorContentHash`, `prefixTemplateId`, `provider`, `model`, `endpoint`, `dimensions`, and `quantization` (`float32` / `int8` / `bit`) so taxonomy, anchor, or model changes automatically invalidate stale entries.
| **System & Privacy** | | |
| `presets` | `Record<string, FolderStyle>` | User-saved custom folder styles templates. |
| `recentlyUsedIcons` | `string[]` | List of recently chosen icon IDs. |
| `showHiddenItems` | `boolean` | Toggles "Stealth Mode" visibility. |
| `showRibbonIcon` | `boolean` | Displays the Stealth Mode eye icon in the sidebar. |
| `vaultPasswordHash` | `string` | SHA-256 hashed password for privacy lock (replaces legacy plaintext `vaultPassword`). |
| `isVaultLocked` | `boolean` | Session state of the password lock. |
| `lastVersion` | `string` | Tracks the last version to show the changelog on update. |

---

## 1.1 Modular Local Icon Storage Schema (`.obsidian/plugins/colorful-folders/icons/`)

To prevent `data.json` bloat (~5KB baseline) and resolve WebDAV / Obsidian Sync data loss issues caused by massive settings payloads:

- **Directory Path**: `.obsidian/plugins/colorful-folders/icons/`
- **Custom User Icons**: Saved to `icons/custom-icons.json`.
- **Downloaded Icon Packs**: Saved to `icons/[pack-prefix].json` (e.g. `icons/tabler.json`, `icons/simple-icons.json`, `icons/octicon.json`).

### File Format:
Each file is a key-value dictionary mapping icon IDs to SVG strings:
```json
{
  "tabler-briefcase": "<svg xmlns=\"http://www.w3.org/2000/svg\" ...></svg>",
  "simple-github": "<svg xmlns=\"http://www.w3.org/2000/svg\" ...></svg>"
}
```

On plugin startup, `loadLocalCustomIcons()` asynchronously reads all JSON files in the `icons/` folder and populates `this.localCustomIcons` in memory. `getCustomIcon(id)` provides O(1) non-allocating access.

---

## 2. `FolderStyle` (Local Override)

Stored inside `customFolderColors` for specific paths.

> [!TIP]
> Items marked with `applyToSubfolders: true` will cascade their visual style down the entire directory tree.

```typescript
interface FolderStyle {
    hex?: string;                    // Background color (hex)
    textColor?: string;              // Label color override (hex) — also the gradient Start Color
    textGradient?: boolean;          // Enables custom rainbow gradient on folder/file text
    textGradientEnd?: string;        // Gradient end color (hex); used with textGradient
    rainbowBrightness?: number;      // Gradient brightness override (1–100, default 50)
    borderRadius?: number;           // Per-folder border radius override (px)
    iconColor?: string;              // Custom icon color override (hex)
    iconId?: string;                 // Custom icon ID (Lucide, emoji, or Custom)
    expandedIconId?: string;         // Optional icon ID when folder is expanded
    activeIconId?: string;           // Optional icon ID when item is active
    opacity?: number;                // Background transparency (0-1). Overrides depth-based progression when set.
    isBold?: boolean;                // Label bold font-weight override
    isItalic?: boolean;              // Label italic style override
    applyToSubfolders?: boolean;     // Cascade color+style to ALL nested subfolders (recursive)
    applyToFiles?: boolean;          // Cascade color+style to files in the immediate folder at each inherited level
    hasDivider?: boolean;            // Displays a section divider before this item
    dividerText?: string;            // Text label inside the divider pill
    dividerColor?: string;           // Custom color for the divider line/pill
    dividerAlignment?: string;       // Alignment of the divider text ('left', 'center', 'right')
    dividerLineStyle?: string;       // Line pattern ('solid', 'dashed', 'dotted', 'double')
    dividerThickness?: number;       // Per-divider line thickness override (px)
    dividerIcon?: string;            // Custom Lucide/emoji divider icon ID
    dividerIconColor?: string;       // Custom color override for the divider icon
    dividerUpper?: boolean;          // Force uppercase on the divider label text
    dividerGlass?: boolean;          // Glassmorphic backdrop filter on the divider
    dividerIconPosition?: 'left' | 'right' | 'both'; // Placement of the divider icon
    dividerPillMode?: 'global' | 'on' | 'off';     // Interactive Pill Mode override
    dividerDescription?: string;     // Premium Markdown hover popover content
    dividerPillColor?: string;       // Background color override for the divider pill
    dividerLinePaddingLeft?: number; // Asymmetrical padding between line and text (Left)
    dividerLinePaddingRight?: number;// Asymmetrical padding between line and text (Right)
    isHidden?: boolean;              // Stealth Mode privacy hide toggle
    aiHash?: string;                 // Compact FNV-1a hash (`h:<hex>`) of path:snippet:tags (legacy raw format also accepted)
    aiMtime?: number;                // Last-classified file stat.mtime for zero-disk-read incremental skips
    iconSource?: 'ai' | 'ai-ollama' | 'ai-custom' | 'embedding' | 'manual' | 'auto' | (string & {});
}
```

---

## 2b. `AutoIconData` (Tiered Icon Resolution Result)

Returned by `IconRepository.getAutoIconData()` to describe matched icon metadata.

```typescript
export interface AutoIconData {
    tier?: number;                      // Tier priority (0: Exact Path/Wildcard > 1: Pack Exact > 2: Custom Rule > 3: Category Rule > 4: Stemmed Fuzzy Match > 5: Contextual Fallback)
    rex: RegExp;                        // Regular expression pattern matched against item name
    emoji: string;                      // Emoji icon representation or ID
    lucide: string;                     // Lucide/SVG icon fallback key or ID
    priority: number;                   // Numerical priority score for tie-breaking
    isCustom?: boolean;                 // True if matched via custom user rule or pack exact key
    emojis?: string[];                  // Variety list of emojis for autoIconVariety
    lucides?: string[];                 // Variety list of Lucide icons for autoIconVariety
    packSource?: string;                // Origin source ('custom', 'lucide', 'simple-icons', 'custom-rule', 'category-default', 'fuzzy-match')
    targetScope?: 'all' | 'folders' | 'files'; // Scope restriction set by the user's custom rule
}
```

---

## 3. The Palette System

Palettes are defined in `src/common/constants.ts` under `PALETTES`. 

The current built-in standard palettes include:
- `Vibrant Rainbow`
- `Muted Dark Mode`
- `Pastel Dreams`
- `Tailwind UI`
- `Tailwind UI Dark`

```mermaid
graph LR
    P[Palette Name] --> C1[Color 1]
    P --> C2[Color 2]
    P --> Cn[...]
    C1 --> R1[RGB: 235, 111, 146]
    C1 --> H1[HEX: #eb6f92]
```

---

## 4. Automation Rules (Auto-Icons)

Auto-icons use a priority-based regex matching system in `AUTO_ICON_CATEGORIES`.

> [!IMPORTANT]
> **Priority Scoring**:
> 1. The plugin takes the folder/file name.
> 2. It iterates through `AUTO_ICON_CATEGORIES`.
> 3. The **first** regex that matches the name "wins".

---

## 5. Persistence Strategy

- **Saving**: `this.saveData(this.settings)`. Wrapped in `plugin.saveSettings()` to trigger UI refreshes.
- **Loading**: `Object.assign({}, DEFAULT_SETTINGS, await this.loadData())` ensures schema compatibility.
- **Debouncing**: Settings changes are debounced to prevent disk I/O bottlenecks.

---

## 5b. Opacity Depth Progression

The background opacity of folder title rows follows a **fixed linear descent** from the root opacity setting:

```
depth 0 (root)  → rootOpacity (default 0.50 = 50%)
depth 1         → subfolderOpacity (default 0.40 = 40%)
depth 2         → subfolderOpacity - 0.08 (32%)
depth 3         → subfolderOpacity - 0.16 (24%)
depth 4         → subfolderOpacity - 0.24 (16%)
depth 5+        → HARD FLOOR: 0.05 (5%, applied when < 0.10) — never goes to zero
```

This formula is implemented in `ColorResolver.resolveOpacity()`. An individual folder can override its own opacity by setting `FolderStyle.opacity`, which bypasses the progression entirely for that specific folder's title row.

The **container tint** (`.nav-folder-children` background) uses a separate, simpler formula:
```
tintOp = max(settings.tintOpacity, depth === 0 ? 0.12 : 0.05)
```
This is always applied using the **child's own resolved color**, not the grandparent's color.

---
---

## 6. Backup & Restore Schema

When exporting data via the "Database management" tools, the generated JSON files follow a standardized wrapper format.

### Folder Style Backup (`cf-folder-backup`)
```json
{
  "type": "cf-folder-backup",
  "version": "1.0",
  "data": {
    "Work/Project-A": {
      "hex": "#ff0000",
      "iconId": "lucide-star"
    }
  },
  "presets": { ... }
}
```

### Divider Backup (`cf-divider-backup`)
```json
{
  "type": "cf-divider-backup",
  "version": "1.0",
  "data": {
    "Resources": {
      "hasDivider": true,
      "dividerText": "Library",
      "dividerColor": "#00ff00"
    }
  }
}
```

> [!NOTE]
> During restore, the plugin validates the `type` field to ensure the data is merged into the correct properties of the `customFolderColors` record.
