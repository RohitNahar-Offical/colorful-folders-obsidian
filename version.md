# Updates for Colorful Folders

## ✨ 5.1.4 — Smarter AI Icons, Faster Scans & Upgraded Embedding Model 

### New
* **AI icon suggestion for one item** — Right-click any note or folder and choose **AI: suggest icon** (or use the Command Palette). Updates only the icon, keeping its color. *(Thanks to @harduino, PR #38)*
* **Skip unchanged items** — New toggle under **Settings → AI** (on by default) that skips items unchanged since the last scan, saving time and API calls. *(Thanks to @harduino, PR #39)*

### Improved
* **Faster, lighter scans** — Unchanged notes are skipped without re-reading them, and AI tracking uses less space in your settings.
* **Smarter icon matching** — Better picks for everyday names (like `Taxes`, `Contracts`, and `StandupNotes`) and closely related topics when using a local AI model.
* **Better note context** — Uses folder location, tags, frontmatter, and a short text preview for more accurate guesses, with safe fallbacks when unsure.

### Fixed
* **Local AI server URLs** — Automatically completes `/v1` addresses instead of failing with a 405 error.
* **Clearer AI messages & safer updates** — Better errors when nothing is assigned, skips hidden files, and protects items renamed or deleted mid-scan.
* **Cleaner titles** — Ignores leading emojis and date IDs (like `20270102-note`) while keeping non-English titles, and stops unrelated `x` names from getting the X/Twitter icon.
* **Reliability** — Instant refresh when changing icon variety settings, and safer handling if an AI model returns unexpected data.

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
