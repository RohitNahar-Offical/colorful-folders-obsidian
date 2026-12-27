# Updates for Colorful Folders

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

## 🐛 5.1.2 — Divider Fixes & Animated Icon Alignment

* **💬 Hover Message Popup Fix:**
  * Fixed the **Edit hover message** live preview box overflowing outside the modal when no dividers were saved yet.
* **🗑️ Immediate Divider Removal:**
  * Fixed a bug where removing a divider did not clear it from the File Explorer immediately and required a plugin/app reload.
* **🎬 Animated Divider Icon Fixes:**
  * Fixed animated divider icons disappearing after saving, and improved divider icon sizing and vertical alignment with divider text.

---

## Full Changelog: https://github.com/RohitNahar-Offical/colorful-folders-obsidian/compare/5.1.2...5.1.3
