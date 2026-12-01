# Customization Guide

This guide provides technical instructions and CSS snippets for advanced customization of the **Colorful Folders** plugin.

## High-Specificity Overrides

The plugin uses `!important` on many of its core styles to ensure cross-theme compatibility. To override these in your own snippets, you must use **higher specificity selectors**.

### 🛠️ Pro Techniques for Increasing Weight
If your styles aren't applying, try these "Weight Boosting" techniques:

1.  **Parent Scoping**: Prefix your selectors with `body` or `.nav-files-container`.
2.  **Selector Chaining**: Instead of `.is-active`, use `.nav-file-title.is-active`.
3.  **Pseudo-class Stacking**: Add `:not(#ignore)` to a selector. Even if `#ignore` doesn't exist, it adds the weight of an **ID** to your selector.
4.  **Class Doubling**: You can repeat a class to double its weight: `.nav-folder-title.nav-folder-title`.

### Example: Top-Level Override
```css
/* Normal Specificity (May fail) */
.nav-file-title.is-active { background: red; }

/* High Specificity (Recommended) */
body .nav-files-container .nav-file-title.is-active { 
    background-color: rgba(255, 0, 0, 0.2) !important;
}

/* "The Hulk" Specificity (Nuclear Option) */
body:not(#_) .nav-files-container .nav-file-title.is-active:not(.nn-file) {
    background-color: #ff0000 !important;
}
```

---

## Icon Customization

### Adjusting Icon Scaling
While the plugin has a global scale slider, you can fine-tune specific icon types (Lucide vs. Custom) using CSS.

```css
/* Resize standard and custom pseudo-element icons */
body .nav-files-container :is(.nav-folder-title, .nav-file-title) :is(.nav-folder-title-content, .nav-file-title-content)::before {
    width: 20px !important;
    height: 20px !important;
}

/* Resize live animated SVG icons */
body .nav-files-container .cf-live-animated-icon svg {
    width: 20px !important;
    height: 20px !important;
}

/* Add a hover animation to icons */
body .nav-files-container :is(.nav-folder-title, .nav-file-title):hover :is(.nav-folder-title-content, .nav-file-title-content)::before {
    transform: scale(1.15) rotate(4deg);
    transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
```

---

## Divider Customization

### Premium Divider Styling
You can transform the look of section dividers by targeting the `.cf-divider-chip.is-pill` and `.cf-divider-line` classes.

```css
/* Create a neon glow effect for dividers */
body .cf-divider-chip.is-pill {
    box-shadow: 0 0 10px rgba(var(--interactive-accent-rgb), 0.4) !important;
    border: 1px solid var(--interactive-accent) !important;
    background: rgba(var(--interactive-accent-rgb), 0.1) !important;
    backdrop-filter: blur(8px) !important;
}

/* Thicker, gradient divider lines */
body .cf-divider-line {
    height: 3px !important;
    background: linear-gradient(to right, transparent, var(--interactive-accent), transparent) !important;
}

### Divider Hover Popovers
The premium markdown hover messages can be styled for better readability or thematic consistency.

```css
/* Glassmorphic Popover Styling */
body .cf-premium-popover {
    background: rgba(var(--mono-rgb-100), 0.1) !important;
    backdrop-filter: blur(20px) saturate(180%) !important;
    border: 1px solid rgba(var(--mono-rgb-100), 0.2) !important;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4) !important;
    border-radius: 12px !important;
}

/* Adjusting the text inside the popover */
body .cf-popover-content {
    font-size: 13px !important;
    line-height: 1.6 !important;
    color: var(--text-normal) !important;
}
```

---

## Advanced Visual Effects

### Luminous Selection (Active File)
The "Luminous Selection" effect highlights the currently active file with gradients and glassmorphism.

#### 🎨 Customization via UI
You can now customize these colors directly in the plugin settings without writing any code:
1. Go to **General > Active item appearance**.
2. Toggle **Use custom active file colors**.
3. Use the **Visual Color Picker** (palette icon) to design your background and text.

#### 🔧 Customization via CSS Variables
The plugin exposes specific variables that you can override in your snippets for a cleaner implementation:

```css
/* Simplest override using CSS variables */
body .nav-file-title.is-active {
    --cf-active-bg: rgba(255, 255, 255, 0.2) !important;
    --cf-active-color: #ffffff !important;
}

/* Full manual override for custom effects */
body .nav-file-title.is-active {
    background-image: linear-gradient(to bottom, rgba(255, 255, 255, 0.15), transparent) !important;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3), inset 0 0 2px var(--interactive-accent) !important;
    border: 1px solid var(--interactive-accent) !important;
}
```

#### 🚀 The Nuclear Option (Overriding Everything)
If you encounter a theme that is extremely aggressive, or if you want to force colors that the UI settings won't allow, you can use a **"Specificity Hack"**. This selector is designed to "win" against almost any other rule.

```css
/* Forces colors even over Luminous Selection */
body:not(.is-grabbing) .nav-files-container .nav-file-title.is-active:not(.nn-file), 
body:not(.is-grabbing) .nav-files-container .tree-item-self.is-active:not(.nn-file) {
    background-color: white !important;
    color: silver !important;
    
    /* Optional: Disable plugin effects */
    backdrop-filter: none !important;
    background-image: none !important;
    box-shadow: none !important;
    border: 1px solid silver !important;
}
```

### Radiant Paths (Connecting Lines)
The connecting lines are rendered as borders on the folder's children container.

> [!TIP]
> You can now adjust the base thickness of these lines directly in the plugin settings under **General > Path and typography > Path line thickness** without using custom CSS.

```css
/* Make the connecting vertical lines thicker and more vibrant */
body .nav-folder-children, 
body .tree-item-children {
    border-left: 3px solid rgba(var(--interactive-accent-rgb), 0.5) !important;
    border-bottom: 3px solid rgba(var(--interactive-accent-rgb), 0.5) !important;
    border-bottom-left-radius: 12px !important;
}

/* Specific color for the path leading to the active file */
body .nav-folder.cf-active-parent > .nav-folder-title ~ .nav-folder-children {
    border-left-color: var(--interactive-accent) !important;
    border-bottom-color: var(--interactive-accent) !important;
}
```

### Rainbow Root Text
If you use the Rainbow Root Text feature, you can customize the gradient:

```css
/* Custom Rainbow Text Gradient */
body .nav-folder-title[data-path$="/"] .nav-folder-title-content {
    background-image: linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff) !important;
    background-clip: text !important;
    -webkit-background-clip: text !important;
    color: transparent !important;
}
```

---

## Glassmorphism & Performance

### Adjusting Blur Intensity
```css
/* Increase the blur for all glassmorphic divider chips & popovers */
body .cf-divider-chip.is-glass,
body .cf-premium-popover {
    backdrop-filter: blur(15px) saturate(150%) !important;
    -webkit-backdrop-filter: blur(15px) saturate(150%) !important;
}
```

### Mobile Optimizations
```css
/* Reduce effects on mobile to save battery */
@media (max-width: 768px) {
    body .nav-file-title.is-active {
        backdrop-filter: none !important;
        box-shadow: none !important;
        border: 1px solid var(--interactive-accent) !important;
    }
}
```

---

## Graph View Color Sync

The plugin can automatically sync your custom folder colors to Obsidian's native **Graph View**. 

### Enabling Graph Sync
1. Open Colorful Folders settings.
2. Navigate to **Integrations > Sync folder colors to Graph View**.
3. Toggle the setting to **On**.

Once enabled, the plugin will inject custom color groups into your `.obsidian/graph.json`. 
- **Non-Destructive**: The plugin preserves any manual color groups you have already created in your graph settings. Your manual groups will always have higher priority.
- **Clean Uninstallation**: If you disable the setting, the plugin automatically removes only its generated groups from the graph configuration.

---

## Notebook Navigator Customization

Since Notebook Navigator uses its own CSS classes, you must use specific selectors to override its styles.

```css
/* Change background of a specific folder in NN */
body .notebook-navigator .nn-navitem[data-path="Your Folder"] {
    background-color: gold !important;
    border-radius: 8px !important;
}

/* Customize the selection glow in NN */
body .notebook-navigator .is-active {
    box-shadow: 0 0 15px var(--interactive-accent) !important;
    filter: brightness(1.2);
}

/* Custom icons in NN list view */
body .notebook-navigator .nn-file[data-path$=".md"] .nn-file-name::before {
    content: "📝 " !important;
}
```

---

## Best Practices
1. **Use `data-path`**: Use the `data-path` attribute to target specific folders/files without affecting others.
2. **Respect Variables**: Use Obsidian CSS variables (like `var(--interactive-accent)`) to ensure your snippets adapt to light/dark modes.

---

## 🔌 Modern CSS Variable Hook Engine (No `!important` Needed)

The plugin's styling engine dynamically exposes standard **CSS Variable Hooks** on all folder and file paths. By scoping overrides to these variables inside standard selectors, you can customize the appearance of any element **natively without using a single `!important` declaration**!

### 📊 Available Hook Variables

| Hook Variable | Description | Default Fallback Value |
| :--- | :--- | :--- |
| `--cf-file-bg` | Background color for files | Active dynamic/tinted background color |
| `--cf-file-color` | Text color for files | Calculated WCAG contrast text color |
| `--cf-folder-bg` | Background color for folders | Dynamic folder background |
| `--cf-folder-color` | Text color for folders | Dynamic folder text color |
| `--cf-active-bg` | Background color for active files | Active highlight color (configured or tinted glass) |
| `--cf-active-color` | Text and border color for active files | Active text highlight color |
| `--cf-selection-bg` | Custom multi-selection background shade | Calculated transparent color overlay (color + 0.15 opacity) |
| `--cf-tag-bg` | Background for tags/flairs/metadata | Dynamic parent 15% opacity color tint |
| `--cf-tag-color` | Text color for tags/flairs/metadata | Calculated contrast text color |

### 🎨 Theme Hooks for Folder Color and Auto Contrast

Colorful Folders also publishes the raw folder color and its own settings, so a theme can compute text and icon colors itself.

On each colored folder row (core File Explorer and Notebook Navigator):

| Hook Variable | Description |
| :--- | :--- |
| `--cf-color` | The folder color as hex. |
| `--cf-color-rgb` | The same color as `r, g, b`. |
| `--cf-colored` | `1` on rows Colorful Folders colors. Target them with `@container style(--cf-colored: 1)`. |
| `--cf-bg-alpha` | The opacity Colorful Folders paints the row background at (0 to 1), after depth fading. Blend `--cf-color` by this amount to judge text against what is on screen. |
| `--cf-custom-text` / `--cf-custom-icon` | `1` when the row has a hand-picked text or icon color, so automatic rules can stand down. |
| `--cf-pair-text` / `--cf-pair-icon` | The palette pair colors from `palettePairs` (Notebook Navigator). |

On `<body>`, in every open window:

| Hook | Description |
| :--- | :--- |
| `.cf-folder-auto` | Present when *Auto contrast* is on. |
| `.cf-folder-auto-snap` | Present when *Snap to black or white* is on. |
| `--cf-auto-steps` | Shift amount in palette steps (0.1 lightness each). |
| `--cf-auto-tolerance` | Snap tolerance in percent. |
| `--cf-subfolder-opacity` | The *Subfolder opacity* setting, so a theme can judge text against what is painted on depth-1 rows. |

```css
/* Black or white folder names, chosen per folder from its own color */
body.cf-folder-auto .nn-navitem.nn-folder .nn-navitem-name {
  color: oklch(from var(--cf-color) clamp(0, (0.62 - l) * 1000, 1) 0 0);
}
```

### 🛠️ Hover and Selection Hook Override Examples

Instead of writing high-specificity overrides that need `!important` to fight with the theme, you can seamlessly bind your custom color design tokens to these variables:

```css
body {
    /* Define your design tokens */
    --nav-item-background-hover: gray;
    --nav-item-color-hover: black;
    --nav-item-background-selected: green;
    --nav-item-color-selected: yellow;
}

/* Override hover states cleanly across folders & files */
body:not(.is-grabbing) .nav-files-container .nav-file-title:not(.is-active):not(.is-selected):hover,
body:not(.is-grabbing) .nav-files-container .tree-item-self:not(.is-active):not(.is-selected):hover {
    --cf-file-bg: var(--nav-item-background-hover);
    --cf-file-color: var(--nav-item-color-hover);
    --cf-folder-bg: var(--nav-item-background-hover);
    --cf-folder-color: var(--nav-item-color-hover);
}

/* Override selection states cleanly across folders & files, inheriting custom selection backgrounds */
body:not(.is-grabbing) .nav-files-container .nav-file-title.is-selected:not(.nn-file),
body:not(.is-grabbing) .nav-files-container .tree-item-self.is-selected:not(.nn-file),
body:not(.is-grabbing) .nav-files-container .nav-file-title.is-selected:not(.nn-file):hover,
body:not(.is-grabbing) .nav-files-container .tree-item-self.is-selected:not(.nn-file):hover {
    --cf-file-bg: var(--cf-selection-bg, var(--nav-item-background-selected));
    --cf-file-color: var(--nav-item-color-selected);
    --cf-folder-bg: var(--cf-selection-bg, var(--nav-item-background-selected));
    --cf-folder-color: var(--nav-item-color-selected);
}
```

---

## 🎨 Cross-Plugin Interoperability (e.g. Calendar Integration)

When creating CSS snippets to customize multiple plugins at once (such as **Colorful Folders** alongside Liam Cain's **Calendar** plugin), it is best practice to decouple your styling declarations to prevent theme conflicts and ensure visual harmony.

By combining the **CSS Variable Hook Engine** of Colorful Folders with clean, variable-based overrides for third-party views, you can build unified theme controllers:

```css
body {
    /* Shared Branding Variables */
    --brand-accent: #ff7b00;
    --brand-accent-glow: rgba(255, 123, 0, 0.2);
    
    /* Calendar Plugin Customization Hooks */
    --calendar-active-day-bg: var(--brand-accent);
    --calendar-hover-day-bg: rgba(var(--mono-rgb-100), 0.08);

    /* Colorful Folders Customization Hooks */
    --cf-active-bg: var(--brand-accent-glow);
    --cf-active-color: var(--brand-accent);
}

/* Style Calendar active days and hover states natively */
.calendar-view .day.active {
    background-color: var(--calendar-active-day-bg) !important;
    border-radius: 50%;
}
.calendar-view .day:hover {
    background-color: var(--calendar-hover-day-bg);
}
```

---

## Tag Color Sync Customization

The **Tag Color Sync** feature injects CSS rules that colorize `#tags` in Live Preview, Reading View, and the Sidebar Tag Pane to match folder colors or custom rules. You can override these styles using the exposed CSS variables.

### CSS Variables Exposed by Tag Color Sync
```css
/* Editor & Reading View tag rules */
body :is([class~="cm-tag-mytag" i], a.tag[href="#mytag" i]) {
    --cf-tag-bg: rgba(r, g, b, 0.2);
    --cf-tag-color: #hexcolor;
    --cf-tag-border: rgba(r, g, b, 0.3);
    --cf-tag-hover-bg: rgba(r, g, b, 0.3);
}

/* Sidebar Tag Pane (:is(.workspace-leaf-content[data-type="tag"], .tag-container)) variables */
:is(.workspace-leaf-content[data-type="tag"], .tag-container) .tree-item-self[data-tag-name="mytag" i] {
    --cf-tag-pane-bg: rgba(r, g, b, 0.12);
    --cf-tag-pane-color: #hexcolor;
    --cf-tag-pane-flair-bg: rgba(r, g, b, 0.22);
    --cf-tag-pane-hover-bg: rgba(r, g, b, 0.20);
    --cf-tag-pane-active-bg: rgba(r, g, b, 0.30);
    --cf-tag-pane-glow: rgba(r, g, b, 0.50);
    --cf-tag-pane-glow-soft: rgba(r, g, b, 0.25);
}
```

### In-Note Hashtag Pill Structure & Spacing
In Live Preview, hashtag pills consist of two CodeMirror span tokens:
- `.cm-hashtag-begin`: Contains the `#` character. Formatted with `padding-left: 8px; padding-right: 4px;` and left-side pill border radii (`12px`).
- `.cm-hashtag-end`: Contains the tag text label. Formatted with `padding-left: 0; padding-right: 8px;` and right-side pill border radii (`12px`).
In Reading View, `a.tag::first-letter` applies `margin-right: 0.15em` to ensure balanced spacing between `#` and the label across all view modes.

### Customization Examples
```css
/* Adjust spacing between '#' and text in Live Preview */
body .cm-hashtag-begin[class*="cm-tag-"] {
    padding-right: 6px !important;
}

/* Override a specific tag's color without touching settings */
body a.tag[href="#projects" i],
body [class~="cm-tag-projects" i] {
    --cf-tag-bg: rgba(255, 100, 0, 0.2) !important;
    --cf-tag-color: #ff6400 !important;
}

/* Custom flair count badge in the Sidebar Tag Pane */
body :is(.workspace-leaf-content[data-type="tag"], .tag-container) .tree-item-self .tree-item-flair {
    font-weight: 600 !important;
    padding: 2px 7px !important;
    font-size: 0.75em !important;
}
```

### Custom Tag Rules Format (in Settings)
Go to **Features → Tag Color Sync → Active Rules** (or define in `tagSyncRules`). Syntax options include:
```
# Flexible separators (= or :)
tagname = #hexcolor
tagname: #hexcolor

# Optional leading # and optional hex hash
#projects = #ff6400
areas = 00aaff
work/tasks = #10b981
café = #e06c75
```
Custom tag rules are fully decoupled from folder matching and will always evaluate and apply across notes and the sidebar Tag Pane.

---

## Outline Pane & In-Note Heading Sync Customization

The **Outline Sync** feature injects lightweight Flyweight CSS rules to harmonize the Outline Pane table of contents and in-note headings (H1–H6) with your active theme palette.

### CSS Variables Exposed by Outline Sync
```css
/* Outline Pane Variables per Heading Level */
.workspace-leaf-content[data-type="outline"] .tree-item-self {
    --cf-h-color: #hexcolor;
    --cf-h-hover-bg: rgba(r, g, b, 0.12);
    --cf-h-active-bg: rgba(r, g, b, 0.24);
    --cf-h-glow: rgba(r, g, b, 0.40);
    --cf-h-glow-soft: rgba(r, g, b, 0.20);
    --cf-h-weight: 600; /* Descends from 700 (H1) to 500 (H6) */
}

/* In-Note Headings Variables (H1 to H6) */
:root {
    --cf-h1-color: #hexcolor;
    --cf-h2-color: #hexcolor;
    --cf-h3-color: #hexcolor;
    --cf-h4-color: #hexcolor;
    --cf-h5-color: #hexcolor;
    --cf-h6-color: #hexcolor;
}
```

### Customization Examples
```css
/* Add left accent borders to active items in Outline Pane */
body .workspace-leaf-content[data-type="outline"] .tree-item-self.is-active {
    border-left: 3px solid var(--cf-h-color) !important;
    padding-left: 8px !important;
}

/* Subtle gradient text on note H1 titles */
body .markdown-rendered h1,
body .cm-editor .HyperMD-header-1 {
    color: var(--cf-h1-color) !important;
    text-shadow: 0 0 12px rgba(var(--mono-rgb-100), 0.08);
}
```

---

## Advanced Icon Rule Builder

The **Icon Rule Builder** UI in the **Icons** settings tab lets you configure precise custom icon matching rules with dedicated target scopes and native operator modes.

### Rule Syntax
```
<pattern> = <icon-id> [@<priority>] [::target] [::mode]
```

### Components

| Token | Description | Options / Range |
| :--- | :--- | :--- |
| `<pattern>` | The search pattern or regex to test against file/folder names. | Any text or valid regex (max 256 chars). |
| `<icon-id>` | The icon ID or emoji to assign. | Lucide (`lucide-briefcase`), icon pack ID (`fa-star`), or native emoji (`📁`). |
| `@<priority>` | Numeric priority determining which rule wins when multiple match. | `1` to `100` (default: `100`, higher wins). |
| `::target` | Scope filter restricting which explorer nodes are evaluated. | `::folders` (folders only), `::files` (files only), or `::all` (both, default). |
| `::mode` | Matching operator mode used for name comparison. | `::contains` (default), `::exact`, `::starts_with`, `::ends_with`, or `::regex`. |

> [!TIP]
> Target and mode can also be specified as a combined suffix, e.g. `::folders:exact`.

### Matching Modes & Performance

- **🔍 Contains (`::contains`)**: Matches if the item name contains the text anywhere (e.g. `work` matches `my-work-notes`). Evaluated via native V8 C++ `includes()` in $< 0.001\text{ ms}$.
- **＝ Exact match (`::exact`)**: Matches only when the item name equals the text exactly (e.g. `work` matches `work`, but not `homework`). Resolves in $O(1)$ via specialized exact-match Maps.
- **⇤ Starts with (`::starts_with`)**: Matches if the item name begins with the text (e.g. `Daily` matches `Daily 2026-11-08`). Evaluated via native `startsWith()`.
- **⇥ Ends with (`::ends_with`)**: Matches if the item name ends with the text (e.g. `backup` matches `vault-backup`). Evaluated via native `endsWith()`.
- **.* Regex pattern (`::regex`)**: Advanced regular expression matching (e.g. `^v\d+` matches version folders). Slashed patterns like `/^v\d+/` and flags are automatically sanitized.

### Scope Isolation
Custom user rules evaluate strictly against the item's own name (`itemContexts`), completely isolated from parent folder names. A folder rule like `projects = lucide-folder ::folders` will style the `projects` folder with the folder icon, but will **never** leak or hijack files located inside that directory.

### Examples

| Goal | Rule Syntax |
| :--- | :--- |
| Match folder named `work` exactly | `work = lucide-briefcase @100 ::folders ::exact` |
| Match daily note files starting with `Daily` | `Daily = lucide-calendar @90 ::files ::starts_with` |
| Match any backup ending in `backup` | `backup = lucide-archive @80 ::all ::ends_with` |
| Match files containing `finance` (including `finance.pdf`) | `finance = lucide-dollar-sign @75 ::files ::contains` |
| Match versioned folders with regex `^v\d+` | `^v\d+ = lucide-tag @60 ::folders ::regex` |

### Live Testing & Editing
The **Active rules** table in settings provides:
- One-click dropdown selectors for **Scope** (`All`, `Folders`, `Files`) and **Mode** (`Contains`, `Exact match`, `Starts with`, `Ends with`, `Regex`).
- Integrated Lucide icon picker modal.
- Pixel-perfect CSS Grid alignment across all rows and languages.
- Instant, debounced style regeneration upon edit without requiring a vault reload.
