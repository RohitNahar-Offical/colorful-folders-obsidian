![Colorful Folders for Obsidian Downloads](https://img.shields.io/github/downloads/RohitNahar-Offical/colorful-folders-obsidian/total?style=for-the-badge&logo=github&logoColor=white&color=0A66C2&label=Downloads) [![Sponsor RohitNahar-Offical](https://img.shields.io/badge/Sponsor-RohitNahar--Offical-ea4aaa?style=for-the-badge&logo=github-sponsors)](https://github.com/sponsors/RohitNahar-Offical)

# 🌈 Colorful Folders for Obsidian — Custom Folder Colors, Smart Icons & File Explorer Styling

**Transform your Obsidian file explorer from a plain text list into a vibrant, organized, and fast visual dashboard.**

**Colorful Folders** is a lightweight, zero-lag Obsidian plugin that automatically applies curated color palettes, animated and static icons, and visual hierarchy to your vault. Whether you want a clean, minimalist workspace or a neon cyberpunk look, this plugin makes finding your notes intuitive and your workspace effortless to scan.

### 📑 Quick Navigation
* [Latest Update: v5.1.4](#-latest-update-v514--upgraded-embedding-model--smarter-ai-icons)
* [Core Features](#-core-features)
  * [Vivid Folder Colors & Visual Hierarchy](#-vivid-folder-colors--visual-hierarchy)
  * [Smart Icons & No-Code Custom Rules](#-smart-icons--no-code-custom-rules)
  * [Per-File & Per-Folder Custom Styling](#-per-file--per-folder-custom-styling)
  * [Vault-Wide Sync (Tags, Headings & Graph View)](#-vault-wide-sync-tags-headings--graph-view)
  * [Privacy Mode, Zero-Lag Speed & Compatibility](#%EF%B8%8F-privacy-mode-zero-lag-speed--compatibility)
* [How to Install](#%EF%B8%8F-how-to-install)
* [Quick Start Pro Tip](#-quick-start-pro-tip)
* [Developer Documentation](#-developer-documentation)

<p align="center">
  <img src="assets/showcase-styles.png" alt="Colorful Folders — Themes, Color Modes & Visual Styles Showcase" width="100%" />
</p>

---

## 🚀 Latest Update: v5.1.4 — Upgraded Embedding Model & Smarter AI Icons

* **🧠 Upgraded Embedding Model:** Smarter icon matching right out of the box for everyday notes and folders (like `Taxes`, `Contracts`, and `StandupNotes`), plus better separation of closely related topics when using a local AI model (such as Ollama).
* **📄 Richer Note Context & Cleaner Titles:** Uses folder location, tags, frontmatter, and short previews for more accurate guesses—while ignoring leading emojis and date IDs (like `20270102-note`), preserving non-English titles, and falling back safely when unsure.
* **⚡ Faster, Lighter Scans:** Cached results refresh automatically when you switch models or settings, with no extra bloat in your saved settings.

---

## ✨ Core Features

### 🎨 Vivid Folder Colors & Visual Hierarchy

* **Automatic Folder Coloring (3 Modes):** Automatically assign distinct colors to top-level and nested folders without manual setup:
  * **Cycle:** Rotates sequentially through your active color palette.
  * **Hierarchy Level:** Colors folders based on their nesting depth, keeping full palette colors vibrant across every level.
  * **Adaptive Heatmap:** Colors items dynamically based on file age so you can spot recent vs. older notes at a glance.
* **Custom Heatmap Age Limits:** Set your own age bands (in days) for Heatmap mode instead of relying on defaults, backed by synchronized table columns and fast binary search (`O(log K)`).
* **Curated & Custom Palettes:** Choose from built-in themes (**Tailwind UI**, **Tailwind UI Dark**, **Cyberpunk**, **Nord**, **Pastel**) or build your own palette using an interactive table with live text/icon previews, drag-and-drop reordering, and one-click deletion.
* **Auto Contrast Engine (WCAG-Compliant):** Automatically calculates readable, WCAG-compliant text and icon colors against any Obsidian light or dark theme using custom shift steps and snap tolerances—complete with per-color checkboxes so you can mix auto-contrast with hand-picked colors.
* **Minimalist & Icon-Only Modes:** Customize how much color appears in your sidebar:
  * **Subfolder Inheritance:** Force child folders to match their parent folder's color.
  * **Outline Only Mode:** Remove background tints while keeping bright connecting lines.
  * **Icon-Only & Files-Only Modes:** Color only the icons and collapse arrows (or only file text) while keeping folder icons and collapse chevrons fully colored with their palette colors.
* **Visual Wayfinding & Rainbow Text:** Highlight your path to the active note with glowing connector lines, or apply custom rainbow text gradients to make standout items pop.

---

### 🤖 Smart Icons & No-Code Custom Rules

* **Simple Custom Icon Rules:** Create custom icon rules using a clean visual grid builder—no coding required. Configure dropdowns for:
  * **Scope:** Choose **Folders**, **Files**, or **All** (keeping folder icons isolated from nested notes).
  * **Matching Mode, Lucide Icon Picker & Priority Weight:** Works seamlessly across all supported languages.
* **Plain-English Matching Modes (No Regex Required):** Match file and folder names using simple rules:
  * **Contains:** e.g., `meeting` matches `Team Meeting Notes`
  * **Exact match:** e.g., `Inbox` matches only `Inbox`
  * **Starts with:** e.g., `Daily` matches `Daily 2026-11-08`
  * **Ends with:** e.g., `Template` matches `Meeting Template`
  * **Regex:** Optional advanced mode with a built-in cheat sheet for patterns like dates (`^\d{4}-\d{2}-\d{2}`) or numbered folders (`01 Projects`).
* **Smart Auto-Icons & Manual Overrides:** Automatically assigns relevant icons based on names (e.g., *Journal* → 📅, *Finance* → 💰, plus `.canvas` and `.excalidraw` support), while letting you pin manual icons to permanently override suggestions.
* **Single-Item AI Icon Suggestion:** Right-click any note or folder and pick **AI: suggest icon**, or run **AI: suggest icon for active file** from the Command Palette—it updates only that item's icon while keeping its color.
* **Open & Closed Folder States:** Set different icons for expanded versus collapsed folders globally or per individual folder.
* **Built-In, Animated & Custom Icon Packs:** Browse and download libraries directly inside **Settings > Icon Settings**—including **Line icons (Animated)**, **Meteocons (Animated)**, **Generative UI (Animated)**, **useAnimations**, **Lucide**, **Simple Icons**, **Tabler**, **FontAwesome**, **Material**, **Bootstrap**, **Remix**, **Feather**, **Boxicons**, **Octicons**, **RPG Awesome**, and **Emoji**, plus custom SVG packs via `.obsidian/icons`.
* **Dynamic Pack Priority:** Drag and drop your installed icon packs to set their priority order so your favorites always take precedence.
* **Standardized Alignment:** Every icon is automatically sized to an `18px` baseline and vertically centered for a crisp, uniform sidebar.

---

### 📁 Per-File & Per-Folder Custom Styling

* **Right-Click Style Menu:** Right-click any file or folder and select **"Set Custom File Style"** to customize its color, icon, corner border-radius (via a range slider), and typography (bold, italic, custom text color, or rainbow gradient).
* **One-Click Tree Inheritance:** Push a folder's custom style down to every subfolder and note inside it with a single click.
* **Sidebar Organization Tools:**
  * **Section Dividers:** Group files cleanly using vertical dividers with custom line styles and glassmorphic popovers.
  * **Dynamic Item Counters:** Display recursive folder and file counts right next to folder names.
  * **Collapse Indicators & Exclusions:** Show or hide folder collapse arrows, and exclude utility folders (like `attachments` or `templates`) from styling.

---

### 🔗 Vault-Wide Sync (Tags, Headings & Graph View)

* **Tag Color Sync:** Tags in Reading Mode, Live Preview, and the Sidebar Tag Pane automatically match styled folder names (e.g., styling a `Work` folder styles `#Work` with luminous glow badges and pill counters) or custom tag rules (e.g., `garden/plant = #5ebd8e`).
* **Outline & Heading Sync:** Sync your active color palette and glow highlights to the Outline Pane table of contents and in-note headings (`H1–H6`).
* **Graph View Sync:** Automatically pushes your folder colors into Obsidian's Graph View as color groups.
* **Notebook Navigator Support:** Runs cleanly alongside the **Notebook Navigator** plugin without loading conflicts, and lets you customize row accent border widths, row spacing gaps, font weights, and corner radius.

---

### 🕵️ Privacy Mode, Zero-Lag Speed & Compatibility

* **Stealth & Privacy Controls:** Hide sensitive files or folders from the file explorer via the right-click menu, preview them semi-transparently with a blur effect using **Ghost Mode**, and lock privacy settings behind a password modal.
* **Zero-DOM Performance Engine:** Built on `adoptedStyleSheets` with `O(1)` lookups, 2,048-entry LRU caching, and safe ReDoS limits—delivering zero GPU lag and 60+ FPS scrolling even in 10,000+ note vaults.
* **Theme-Friendly & Standards Compliant:** Uses standard CSS masks (`mask-image` and `-webkit-mask-*`) and exposes CSS variables (`--cf-color`, `--cf-subfolder-opacity`, `--cf-bg-alpha`, `--cf-has-custom-text`, `--cf-has-custom-icon`) so community themes can adapt automatically.
* **AI Icon Suggestions & Incremental Classification:** Right-click any file or folder to run **AI: suggest icon** (or use **AI: suggest icon for active file** in the Command Palette). **Skip unchanged items** (on by default) reuses existing AI icons via `aiMtime` and compact FNV-1a hashes to avoid unnecessary reads and requests. Custom `/v1` OpenAI-compatible endpoints (e.g., OmniRoute) automatically resolve to `/v1/chat/completions`.
* **Cross-Platform & Multilingual:** Works seamlessly on **Windows**, **macOS**, **Linux**, **Android**, and **iOS**, with full translations in 9 languages (**English**, **German**, **Spanish**, **French**, **Japanese**, **Russian**, **Slovak**, **Simplified Chinese**, **Traditional Chinese**).
* **100% Offline & Secure:** Zero data is ever sent over the network, and all SVG parsing and CSS selectors are sanitized for vault safety.

---

## 🛠️ How to Install

### Via Obsidian Community Plugins (Official & Recommended)

1. Open Obsidian and navigate to **Settings** > **[Community plugins](https://community.obsidian.md/plugins/colorful-folders)**.
2. Click **Browse** next to Community plugins.
3. Search for **[Colorful Folders](https://community.obsidian.md/plugins/colorful-folders)**.
4. Click **Install**, then click **Enable**.

### Via BRAT (For Beta Releases)

*Want to test the absolute latest features before they hit the store?*

1. Install the **BRAT** plugin from the Obsidian Community gallery.
2. Go to **Settings** > **BRAT** > **Beta Plugin List**.
3. Click **Add Beta plugin**.
4. Paste the repository URL: `https://github.com/RohitNahar-Offical/colorful-folders-obsidian`
5. Click **Add Plugin**.
6. Enable **Colorful Folders** in your **Community plugins** tab.

---

## 💡 Quick Start Pro Tip

Access all styling configurations by navigating to **Settings > Colorful Folders**. Look for the large **"💡 Pro Tip"** banner at the top of the settings page to discover hidden tricks, including how to set up custom color overrides!

---

## 👨‍💻 Developer Documentation

Looking to understand the internal architecture, contribute features, or debug the styling engine? Check out our comprehensive technical guides:

* **[Master Documentation Index](docs/DOCUMENTATION_INDEX.md):** The entry point for all technical documentation and subsystem guides.
* **[Internal Engine Architecture](docs/architecture/ARCHITECTURE.md):** Deep dive into the Zero-DOM rendering pipeline and logic flow.
* **[Codebase Subsystems Guide](docs/architecture/CODEBASE_GUIDE.md):** Comprehensive guide to all source files and services.
* **[Customization Guide](docs/styling/CUSTOMIZATION.md):** Advanced CSS snippets and styling overrides.

---

## 🎨 More Plugins by Rohit Nahar

* **[Callout Atelier](https://github.com/RohitNahar-Offical/callout-atelier)** ([Obsidian Community Store](https://community.obsidian.md/plugins/callout-atelier)) — Turn plain Obsidian callouts into custom styled cards, inline callout pills, gradients, neon glows, and multi-column note dashboards with a **no-code visual editor** and **one-click color themes** (no CSS required), ready-made note-taking presets, and full support for animated icons from Colorful Folders.

---

**Developed with ❤️ by [ROHIT-NAHAR](https://github.com/RohitNahar-Offical)**
