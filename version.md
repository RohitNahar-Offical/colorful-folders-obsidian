# Updates for Colorful Folders

## ✨ 5.1.4 — Smarter AI Icons, Faster Scans

### New
* **Suggest an icon for a single file or folder** — Right-click any note or folder and pick **AI: suggest icon**, or run **AI: suggest icon for active file** from the Command Palette. It updates only that item's icon while keeping its color. *(Thanks to @harduino, PR #38)*
* **Skip unchanged items** — A new toggle (on by default) under **Settings → AI** that skips files and folders that haven't changed since the last scan, saving time and API/model calls. *(Thanks to @harduino, PR #39)*

### Faster & Lighter
* **Faster repeat AI scans** — Unchanged notes are skipped right away without re-reading their contents.
* **Smaller settings file** — AI icon tracking now takes much less space in your saved settings.

### Fixed
* **Better support for local AI servers (like OmniRoute)** — If your custom server URL ends with `/v1`, the plugin now completes the address automatically instead of failing with a 405 error.
* **Clearer AI error message** — Shows a helpful message when no icons are assigned instead of saying "Successfully assigned icons to 0 vault items."
* **Safer single-item suggestions** — Skips hidden files and leaves your item untouched if it gets renamed or deleted while the AI is still responding.
* **Instant icon variety updates** — Changing icon variety settings now refreshes your cached icons properly.

---

## 🏷️ 5.1.3 — Separate Tag Colors from File Icons & Smarter Auto-Icons

### New
* **Use note tags for icons dropdown** under **Settings → Icons → Automation engine** with three options: **Off (recommended)**, **Fallback** (only checks tags when a filename has no match), and **Override** (checks tags before filenames).
* **Duplicate-icon warning banner** shown when tag matching is turned on, so you know notes sharing a tag can get the same icon.
* **Nested tag support** — tags like `#work/projects/design` now check the most specific part first (`design`).
* Translations for all 8 supported languages.

### Changed
* **Tag Color Sync** now only colors tags inside notes and the Tag Pane — it no longer changes your file icons.
* **Default tag icon behavior is now Off**, so notes keep unique icons based on their filenames right out of the box.
* Switching the tag icon dropdown now **updates icons instantly** without reloading Obsidian, and skips reading tags when set to **Off** for faster performance.

### Fixed
* Notes sharing the same tag (like `#project`) no longer get forced into the exact same icon when **Tag Color Sync** is enabled.
* AI icon classification no longer skips notes just because they matched a built-in pack icon or tag.

---
