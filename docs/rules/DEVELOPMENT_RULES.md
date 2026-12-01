# Colorful Folders: Core Development Rules & Post-Mortems

> This document is the consolidated **'source of truth'** for developing this plugin. It was updated for **Version 5.0.0+ Zero-DOM Architecture** after battling **30 distinct incidents** involving performance bottlenecks, virtualized DOM rendering, and third-party plugin interactions.
>
> **ALL AGENTS AND DEVELOPERS MUST ADHERE TO THESE RULES TO PREVENT REGRESSIONS.**

---

## 1. CSS & DOM Styling (The Virtualized List & Zero-DOM Rules)

**RULE 1.1: Never style virtualized lists with JS inline styles.**
Obsidian (and Notebook Navigator) recycle DOM rows instantly during scrolling. Inline styles injected by JS will be wiped out or flicker. *(Incident #1 [superseded], #7 [superseded])*

**RULE 1.2: Use `CSSStyleSheet` for dynamic CSS, NEVER `<style>`.**
To pass Obsidian's `no-forbidden-elements` linter rule, inject dynamic CSS using `new CSSStyleSheet()` and `document.adoptedStyleSheets`. *(Incident #5, #28)*

**RULE 1.3: Strip React's inline styles cleanly without DOM thrashing.**
If Obsidian's React engine forces unwanted inline styles (e.g., `padding-inline-start`), do not fight it with aggressive DOM observers unless gated by opt-in settings. Re-apply layouts using clean static CSS. *(Incident #24, #25, #26)*

**RULE 1.4: Scope all global CSS.**
Any generic CSS rules (e.g., `display: flex`) must be strictly scoped to `.nav-files-container` to prevent layout collapse in the rest of the Obsidian UI. *(Incident #4)*

**RULE 1.5: `background-clip: text` isolation.**
Gradients must be applied directly to the text-content child (e.g., `.nav-folder-title-content`, `.nav-file-title-content`), NEVER to a parent row container that also has a `background-color`. If both coexist on the same element, the browser renders the background-color over the gradient. *(Incident #21)*

**RULE 1.6: Zero-DOM Pseudo-Element Icons.**
Do not inject physical HTML elements (`.cf-icon-wrapper`, `<div>`, `<svg>`) into file tree nodes. Render all custom icons via CSS `::before` / `::after` pseudo-elements using `data-cf-path` attribute selectors and CSS `-webkit-mask-image` data URIs. *(Incident #20 [superseded], #28)*

**RULE 1.7: Use `[data-path]` selectors for virtualized list styling.**
For virtualized lists (Obsidian file explorer and Notebook Navigator), use direct high-specificity CSS selectors targeting `[data-path="..."]` for O(1) rendering. Never rely on JavaScript to inject classes or styles per-row during scroll. *(Incident #7 [superseded])*

**RULE 1.8: CSS Firewall for third-party plugin isolation.**
When generating CSS that could leak into Notebook Navigator or other file-tree plugins, append `:not(.nn-file):not(.nn-navitem)` to general icon/layout selectors. Never mix JS DOM injection + CSS styling for the same visual element in virtualized contexts. *(Incident #9)*

**RULE 1.9: Target native classes, not wrapper classes, in Notebook Navigator.**
Do not target NN's wrapper classes (`.nn-navitem`) for layout mechanics. Rely on the native classes it injects (`.nav-folder-title`, `.nav-file-title`) and elevate specificity safely using the `body` prefix. *(Incident #8)*

**RULE 1.10: Respect Third-Party Plugin Visibility (Folder Notes).**
Never inject global nuclear `display: none !important` rules targeting class names or attributes owned by third-party plugins (e.g. `.is-folder-note`, `[data-folder-note="true"]`). Respect the host app's and target plugin's visibility state. *(Incident #30)*

**RULE 1.11: SMIL SVG Animation Recovery on Scroll.**
When rendering live SMIL animated SVGs, never rely on `unpauseAnimations()` or `setCurrentTime(0)` alone to recover chained-syncbase animations (`begin="0;prev.end+0.15s"`). Chromium suppresses time events when elements are offscreen, breaking the syncbase loop permanently. Always replace stalled `<svg>` elements with a freshly cloned template upon viewport entry using an `IntersectionObserver`. *(Incident #36)*

**RULE 1.12: Strict Viewport & Container Selector Scoping for Fast Scrolling.**
Global layout resets and tree item selectors (`.tree-item-self`, `.tree-item-inner`, `> *`, collapse indicators) must ALWAYS be strictly anchored to their specific workspace leaf container (e.g., `body .nav-files-container`, `.workspace-leaf-content[data-type="outline"]`, `.workspace-leaf-content[data-type="tag"]`). Never write un-scoped selectors like `body .tree-item-self` or `:is([data-type="outline"], ...)` without an explicit leaf container anchor. Broad selectors defeat Chromium's ancestor Bloom filter, causing the browser to evaluate style rules across all sidebar panes (Outline, Tag pane, Search, Bookmarks) on every scroll frame and producing severe scrolling jitter. *(Incident #37)*

**RULE 1.13: First-Class Special Format Icon Support (.canvas & .excalidraw).**
Never inject global pseudo-element suppression rules against `.canvas` or `.excalidraw` files. Treat them as first-class citizens in Tier 0.9 (`EXTENSION_AUTO_ICONS` mapping `canvas` to `frame` and `excalidraw` to `pencil-ruler`). When rendering, dynamically hide native tree-item-icons via path-targeted `hideNativeTreeIcon_${safePath}` rules, allowing Colorful Folders icons to render in the file's theme color without double-icon artifacts. *(Incident #46, #49)*

**RULE 1.14: Dual-Target Selection for Third-Party Container Slots (Notebook Navigator).**
When injecting icons into third-party container items (such as Notebook Navigator `.nn-file`), never target child icon elements (like `.nn-file-icon`) alone. Third-party virtualized containers frequently omit child icon spans when no external icon is preset, rendering an empty slot (`.nn-file-icon-slot`). Always use dual-target selectors: `body .notebook-navigator .nn-file[data-path="..."] .nn-file-icon-slot, body .notebook-navigator .nn-file[data-path="..."] .nn-file-icon:not(.nn-file-icon-slot *)` with `flex: 0 0 auto !important; flex-shrink: 0 !important;` to ensure icons render reliably whether the container slot is empty or populated. *(Incident #48)*

**RULE 1.15: Dual-Action Coexistence & Scoped Pseudo-Element Suppression.**
When supporting dual-action visual states on interactive containers (e.g., a static Lucide icon for closed folder action vs a dynamic SMIL animated icon for open folder action, or vice versa):
- NEVER use a single scalar `iconId` to track target elements in dynamic services. Use structured state tracking (`RegisteredAnimatedTarget: { closedIconId?: string; openIconId?: string; iconId?: string }`).
- NEVER apply coarse, blanket CSS suppression rules (`.cf-animated-icon-active::before { display: none !important; }`) across both states.
- ALWAYS use scoped state-specific suppression rules in CSS (`.nav-folder:not(.is-collapsed) > .cf-has-animated-open .nav-folder-title-content::before` and `.nav-folder.is-collapsed > .cf-has-animated-closed .nav-folder-title-content::before`) so that static CSS masks and live dynamic SVGs never render concurrently or overlap. *(Incident #51)*

**RULE 1.16: Optical Scale Factor for Embedded SVG ViewBoxes.**
Static icons rendered via CSS `-webkit-mask-image` occupy 100% edge-to-edge bounding geometry within `1em`. By contrast, standalone animated icon packs (such as `line-md`) embed internal padding and margins within their native `24x24` viewBoxes. Always apply an optical scaling multiplier (`calc(1.3em * iconScale * wideScale * 1.15)`) to live animated icon elements across both static CSS declarations (`BaseCssGenerator.ts`) and dynamic component dimensions (`StyleGenerator.ts`) to ensure optical visual parity with static mask icons. *(Incident #51)*

**RULE 1.17: Preserve Text Container Height & Calibrate Sibling Margins for Animated Icons.**
When hiding `::before` inside `.nav-folder-title-content` / `.nav-file-title-content` / `.tree-item-inner` (which use `overflow: hidden !important`), always enforce explicit `line-height: 1.45 !important` and `min-height: var(--cf-animated-icon-size, 1.45em) !important` on the text container so character descenders (`g`, `j`, `p`, `q`, `y`) are never clipped. Keep sibling `.cf-live-animated-icon` aligned with `align-self: center !important`, `margin-left: 0 !important`, and `margin-right: 7px !important` (reset to `0/0` inside `.notebook-navigator`) to account for the `1.15x` optical viewBox padding. *(Incident #59)*

---

## 2. Main Thread Performance (Scroll, Drag, & Startup Lag)

**RULE 2.1: NO Dynamic `:has()` for high-traffic states.**
Never use CSS `:has()` for drag, hover, or active states (e.g., `.nav-folder:has(.is-active)`). Replace with O(1) JavaScript class toggles (e.g., `.cf-has-divider`, `.cf-hidden`, `.cf-active-parent`). *(Incident #15)*

**RULE 2.2: Observer Scroll Guards & RAF Batching.**
Never run full `querySelectorAll` or synchronous DOM injections inside observers attached to the file explorer. Use `!this.isScrolling` guards to pause during scroll, pass `addedNodes` directly instead of full-container scans, and batch DOM writes in `requestAnimationFrame`. *(Incident #14 [superseded])*

**RULE 2.3: Debounce Observer initialization on rapid events.**
Never bind synchronous observer setup/teardown logic directly to high-frequency events like `layout-change`. Wrap the initialization in a 500ms `obsidian.debounce`. *(Incident #24)*

**RULE 2.4: Guard observer init during drag operations.**
Add `if (this.isDragging) return;` at the start of observer re-initialization functions. Obsidian's mid-drag hover events fire `layout-change`, which can re-create observers and cause layout thrashing. *(Incident #15)*

**RULE 2.5: Chunk heavy I/O and defer initialization.**
Defer layout queries to `app.workspace.onLayoutReady()`, and chunk file I/O using `setTimeout(..., 0)` to prevent startup freezes. Batch large filesystem operations (e.g., custom SVG file reads) in chunks of 50. Skip hidden dot-folders (`.smart-env`, `.git`, `.obsidian`) at the root level. *(Incident #18, #26)*

**RULE 2.6: Debounce Settings Persistence.**
Settings disk writes must be debounced by at least 1,000ms using `saveDataDebounced`. Avoid synchronous `saveData()` calls inside loops or high-frequency UI events. *(Incident #19)*

**RULE 2.7: $O(1)$ Keystroke & High-Frequency Event Handlers.**
Never allocate arrays or iterate over LRU cache keys inside high-frequency event handlers like `metadataCache.on('changed')` or `vault.on('modify')`. All keystroke event listeners must execute in < 0.01ms (using $O(1)$ direct key operations) to preserve the 16.6ms budget required for Smooth Cursor and 60 FPS editor responsiveness. *(Incident #31)*

**RULE 2.8: Zero-DOM Data-Attribute Tagging.**
Tag file tree nodes using `data-cf-path` dataset attributes instead of modifying child DOM structure. Dataset attribute updates do NOT fire `childList` mutation events, eliminating third-party observer race conditions with plugins like *Smart Connections*. *(Incident #27 [superseded], #28)*

**RULE 2.9: Whitelist MutationObserver class filters.**
Never bind `MutationObserver` to high-traffic elements like `document.body` without extreme filtering. Always whitelist the specific classes you care about (e.g., `theme-dark`, `theme-light`, `cf-show-hidden`) and ignore noisy interaction classes (`is-dragging`, `is-focused`, `workspace-leaf-active`). *(Incident #13)*

**RULE 2.10: Cache expensive computations.**
Cache color palette lookups (`_cachedPalette`, `_cachedPaletteKey`), hex-to-RGB parsing (`rgbCache`), and other frequently-called utility results. Avoid rebuilding palettes on every `getEffectiveStyle()` call. *(Incident #18)*

**RULE 2.11: Filter workspace event handlers by view type.**
In `EventTrackerService`, high-frequency workspace events like `active-leaf-change` must strictly check the view type (`leaf?.view?.getViewType() === "tag"`) before triggering subtree sweeps or dataset synchronizations. Never perform full document queries or DOM class updates unconditionally during note navigation. *(Incident #37)*

**RULE 2.12: Zero-DOM Scanning on Scroll & Mutation Observers.**
Never perform `container.querySelectorAll(...)` sweeps or auto-icon classification across visible rows inside scroll listeners or mutation observer callbacks. Pre-register dynamic targets (e.g., animated icons) during stylesheet generation (`StyleGenerator.generateCss()`) in an $O(1)$ memory map. Runtime synchronization on scroll must be strictly bounded to $O(K)$ where $K$ is the number of active animated elements, executing direct `querySelector([data-path="..."])` lookups only for registered targets. *(Incident #47)*

**RULE 2.13: Zero-Cost High-Frequency Listener Early Exits.**
Document-wide or high-frequency event listeners (such as window clicks, `file-open`, or scroll events) must feature an instant $O(1)$ early exit (`if (!this.plugin.animatedIconService?.hasAnyAnimatedIcons()) return;`). Never execute `target.closest(...)`, create closure functions, or schedule `setTimeout()` timers inside click/navigation listeners when the underlying feature is inactive in user settings or vault state. *(Incident #53)*

**RULE 2.14: $O(1)$ Prefix Checks for Pack Classification.**
When classifying icons during vault traversals or cold starts, never perform heavy I/O or regex parsing unconditionally. Always use fast $O(1)$ prefix string checks (e.g. `iconId.startsWith('line-md-') || iconId.startsWith('linemd-')`) to identify known animated or specialized packs instantly, completely bypassing raw SVG fetching and regular expression parsing. *(Incident #53)*

**RULE 2.15: Parallel Disk I/O, Monotonic Cache Versions & Cooperative Yielding.**
Read local pack JSON files concurrently with `Promise.all`, fast-path trusted Iconify SVG strings instead of running synchronous `DOMParser` across 10k+ icons, and track dictionary mutations with monotonic integer counters (`_customIconsVersion`) for $O(1)$ dirty checks rather than `Object.keys().length`. In `StyleGenerator.traverse()`, yield cooperatively (`setTimeout(resolve, 0)`) when traversal exceeds 12ms, and never re-invoke `initStaircaseStyleStripper()` on `file-open` when `MutationObserver` is already active. *(Incident #57, #58)*

---

## 3. Multi-Window & Ecosystem Compatibility

**RULE 3.1: Architect for Popout Windows.**
Do not assume the plugin only runs in `activeDocument`. Bind stylesheets, drag events, and observers to ALL open documents using a `getOpenDocuments()` helper, and hook into `"window-open"` to dynamically adopt sheets and register hooks on new windows. *(Incident #16)*

**RULE 3.2: Always provide a neutral UI fallback.**
When overriding UI elements in third-party plugins, always provide a default fallback (e.g., a Lucide folder/file icon at 50% opacity) to prevent blank items. *(Incident #10)*

**RULE 3.3: Use `activeDocument` instead of `document`.**
Always use `activeDocument` (or iterate `getOpenDocuments()`) for DOM queries. Using bare `document` will fail silently in popout windows and trigger the `obsidianmd/prefer-active-doc` linter rule. *(Incident #6, #16)*

---

## 4. TypeScript, Build Integrity & Code Quality

**RULE 4.1: ALWAYS run `npm run build`.**
TypeScript does not run natively in Obsidian. If you modify `.ts` files, you **must** compile the `main.js` bundle before testing. *(Incident #25)*

**RULE 4.2: Describe all Linter disables.**
Always use `// eslint-disable-next-line rule-name -- Reason here`. Bare `eslint-disable` comments without descriptions will be rejected by the Obsidian store automated scanner. *(Incident #3)*

**RULE 4.3: Safely parse JSON.**
`JSON.parse` returns `any`. Use strict interfaces (e.g., `BackupData`) to type it. Replace property destructuring with explicit `delete` loops on shallow clones to avoid unused variables. *(Incident #6)*

**RULE 4.4: Keep core math single-sourced (DRY).**
Do not duplicate color calculation or opacity math. Export static calculations (`resolveColor`, `resolveOpacity`, `resolveTextColor`) as shared utility functions. Use a singleton `StyleGenerator` instance, not dynamic reinstantiation. *(Incident #17)*

**RULE 4.5: Always verify interface ↔ class alignment after refactors.**
After removing or renaming properties in `types.ts`, verify the implementing class in `main.ts` still satisfies the interface contract. *(Incident #2)*

**RULE 4.6: Consolidate shared DOM queries.**
Do not have 4+ different container query blocks scattered across files. Consolidate into a single shared helper (e.g., `getAllExplorerContainers()`) used by `main.ts`, `DividerManager.ts`, and `DOMObserverService.ts`. *(Incident #17)*

**RULE 4.7: Run the linter before pushing.**
Always run `npm run lint` before committing, especially after adding features that use generic objects or DOM manipulation. *(Incident #6)*

**RULE 4.8: Pin `@typescript-eslint` to match `eslint-plugin-obsidianmd`'s bundled version.**
Check what version of `typescript-eslint` is bundled inside `eslint-plugin-obsidianmd` (`npm list eslint-plugin-obsidianmd`). Pin your top-level `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` to that **exact same version** (e.g., `8.65.0`). A version mismatch causes type-aware rules to crash silently, making local lint pass while the store bot fails. *(Incident #29)*

---

## 5. UI/UX Standards & Edge Cases

**RULE 5.1: Use Native Obsidian UI Components.**
Use `new obsidian.Setting().addToggle()` instead of raw `<input type="checkbox">` to ensure visual consistency, correct scaling across themes, and accessibility. *(Incident #23)*

**RULE 5.2: Previews must share the exact rendering engine.**
A UI preview must use the identical utility functions, gradient stop counts, font-weight values, and CSS reset values (e.g., `"initial"` not `"normal"`) as the actual renderer. Codify shared utility functions for gradient rendering. *(Incident #22)*

**RULE 5.3: Normalize User Inputs & Auto-Initialize.**
Validate and expand all user inputs (e.g., converting `#f00` to `#ff0000`). When enabling a compound feature (like a gradient), auto-initialize all required fields. *(Incident #12, #23)*

**RULE 5.4: Always Mirror Event Listeners & Options.**
Any event listener registered on an element MUST be explicitly unregistered in the `onunload()` / `destroy()` lifecycle with matching `AddEventListenerOptions | boolean` (e.g. capture flags), and cross-platform workspace listeners should be unified in `registerWorkspaceEvents()`. *(Incident #12, #54)*

**RULE 5.5: Reset UI state on Reset buttons.**
When providing "Reset" buttons in modals, store references to `ToggleComponent` instances, and explicitly call `.setValue(false)` to keep the UI in sync with data. *(Incident #23)*

**RULE 5.6: All new user-facing strings MUST use `t()` from the i18n system.**
Never add hardcoded strings to UI files. Add every key in `src/lang/locale/en.ts` and all supported locale files, and use `t("your.key")`. *(Post-localization refactor)*

---

**RULE 5.7: SMIL Animation Tag Preservation.**
Never strip `<animate>`, `<animateTransform>`, `<animateMotion>`, or `<set>` tags from SVG sanitizers; preserve them for live SMIL vector rendering via `AnimatedIconService`. *(Incident #32)*

**RULE 5.8: Manual Selection Top Priority.**
Explicit user selections (`fileStyle.iconId` / `customStyle.iconId`) must unconditionally override title-matched auto-icons and AI predictions. *(Incident #33)*

**RULE 5.9: Bounded LRU Caches for Long-Lived Data.**
Never store unbounded SVGs, data URIs, or vector tokens in plain Maps; always use bounded `LRUCache` to cap maximum memory footprint. *(Incident #35)*

**RULE 5.10: Atomic Clean Across Storage Layers.**
When resetting or hard cleaning (`hardReset()`), purge both vault (`.obsidian/icons`) and plugin (`colorful-folders/icons`) directories in parallel via `clearAllIconPacksAndCustomIcons(true)` (accounting for pack aliases via `IconPackIndex.matchesPackId`), clear in-memory dictionaries and caches, reset settings & regenerate styles immediately, and restore baseline packs asynchronously via `restoreBaselinePacksInBackground()`. *(Incident #34, #56, #57)*

**RULE 5.11: Native Icon Grid ViewBox Detection.**
Never assume all SVG icon packs use `24x24` viewBoxes. Check `data.info?.height` or pack prefixes (`bi`, `octicon`) before defaulting viewBox dimensions when importing Iconify JSON sets. A `16x16` vector placed in a `0 0 24 24` viewBox causes off-centering and scale loss. *(Incident #39)*

**RULE 5.12: Strict Prefix Matching for Icon Packs.**
Never use loose substring inclusion (`includes()`) for pack membership, counting, or categorization. Always match on strict prefix boundaries (`startsWith("<prefix>-")` or `startsWith("<prefix>:")`) to prevent cross-pack brand collisions (e.g. `simple-icons-bootstrap` falsely claiming to belong to Bootstrap Icons). *(Incident #40)*

**RULE 5.13: Folder Icon Resolution Must Retain `color.hex` Fallback.**
Never drop `color.hex` from the folder icon resolution chain or couple folder icon colors directly to text colors (`folderStyles.t`). When `colorText` is disabled (`"none"` or `"files"`), `resolveTextColor()` returns `var(--text-normal)` (neutral black/gray). The icon fallback chain must always be `customStyle?.iconColor || inheritedStyle?.iconColor || palettePair?.icon || color.hex || folderStyles.t` so folder icons correctly reflect the active color mode (Hierarchy, Cycle, Monochromatic, Heatmap). *(Incident #41)*

**RULE 5.14: Custom Icon Rules Must Match Item Names Only, Never Parent Folders.**
Custom user rules (`IconRuleSet`, Tier 0.8) must evaluate strictly against the item's own name contexts (`itemContexts: [lName, sanitized, cleanSanitized]`). Never inject directory ancestry or parent folder names (`parentFolder`) into custom rule evaluation. Directory ancestry is reserved strictly as a secondary heuristic fallback hint for Tier 2/3 Category Trie classification. Injecting parent folder context into custom rules causes child files to inherit rules intended for their parent folders, hijacking their visual icons. *(Incident #42)*

**RULE 5.15: Custom Icon Rules Operator Modes & Native String Optimization.**
Custom user rules must support explicit operator matching modes (`contains`, `exact`, `starts_with`, `ends_with`, `regex`). Non-regex modes must evaluate via native V8 string operators (`includes`, `===`, `startsWith`, `endsWith`) to guarantee sub-millisecond execution with zero RegExp engine overhead or backtracking risks in large vaults. Unadorned rules must default to priority `100` to align with the `1-100` UI scale.

**RULE 5.16: Settings Rule Builder Rows Must Use Rigid CSS Grid Layout.**
Rule builder UI rows in `IconSettingSection.ts` must use rigid CSS Grid tracks (`gridTemplateColumns: '110px 135px 1fr 36px 55px 24px'`) with `minWidth: '0'` on pattern inputs instead of variable-width flexbox. This guarantees strict vertical column alignment across rows regardless of localized label lengths ("Folders" vs "Files", "Exact match" vs "Contains") or selection states.

**RULE 5.17: Folder Collapse Indicators Must Bind to Icon Color, Not Text Color.**
Folder collapse indicators, chevrons, and folder icon SVGs (`collapseSels`) must always be styled with `color: ${effFolderIconColor} !important;` instead of `folderStyles.t`. When `colorText` is set to `"none"` or `"files"`, `folderStyles.t` resolves to `var(--text-normal)` (neutral black/white), which must only affect text labels. Binding collapse icons to `effFolderIconColor` guarantees that users who configure icon-only setups retain vibrant palette colors across both folder icons and collapse chevrons. *(Incident #43)*

**RULE 5.18: CssGrouper Signature Keys Must Include Distinct Sub-Properties.**
When adding CSS rules to `CssGrouper`, signature keys (`signatureKey`) must encompass all varying dynamic sub-properties (e.g. `--cf-icon-color`, `--cf-file-color`, `--cf-file-bg`). Never key row rules solely by background hex or opacity; doing so allows items that share background colors to collide in the grouper map and bleed hand-picked custom icon colors or custom text colors onto uncustomized siblings.

**RULE 5.19: Safe SVG Decoding & Data-URI Stroke Integrity.**
Never pass arbitrary SVG source code directly to `decodeURIComponent()` without defensive `try...catch` guards, as CSS `@keyframes` percentages (`0%`, `100%`) trigger `URIError: URI malformed`. Always sanitize backslash-escaped quotes (`\"`) prior to DOM parsing. When normalizing SVG vectors for CSS mask Data-URIs, ensure `stroke="currentColor"` is set whenever `hasStroke` is true (even when `hasFill` is present) and use explicit `#000000` stroke definitions in fallback data URIs to guarantee 100% opaque alpha masks across all browser engines. *(Incident #45, #46)*

**RULE 5.20: Deterministic Variety Seeding & Self-Healing Cache Invalidation.**
When implementing variety, randomization, or pseudo-random distribution algorithms:
- NEVER hash only the item name (`hashString(name)`) if a customizable seed setting exists. ALWAYS factor the seed into the composite hash key: `hashString(seed !== 0 ? `${baseStr}#${seed}` : baseStr)` where `baseStr = path || name`.
- ALWAYS rotate variety candidate pools (`[selected, ...remaining]`) so that downstream pack resolvers and fallback chains respect the variety pick.
- ALWAYS back randomized settings with self-healing cache guards (e.g. tracking `_lastVarietySeed` and `_lastVarietyEnabled` in `getAutoIconData()`) and trigger explicit cache flushes (`iconManager.invalidateAutoIconCache()`, `animatedIconService.invalidateCache()`) and immediate style updates (`await generateStyles()`) upon user click, coupled with instant UI feedback (`Notice`). *(Incident #52)*

**RULE 5.21: Leak-Free Teardown & DOM Restoration on Plugin Unload.**
When destroying or unloading a plugin instance:
- NEVER leave dynamically mounted DOM elements (`.cf-live-animated-icon`) or custom state classes (`cf-animated-icon-active`, `cf-has-animated-closed`, `cf-has-animated-open`) attached to Obsidian's file explorer rows.
- ALWAYS implement an active DOM teardown routine (e.g. `clearAllLiveAnimatedIconsFromDom()`) that removes all injected elements, strips state classes, clears container scroll listeners (including third-party panes like Notebook Navigator), and frees in-memory LRU caches (`invalidateCategoryCache()`). *(Incident #53)*

**RULE 5.22: Boxless & Frameless Animated SVG Sanitization.**
When processing, importing, or mounting animated SVG vector elements (such as generative icons):
- NEVER leave transparent or colored outer bounding boxes, framing rectangles, outlines, border-radii, or rigid 32x32 hit-target rects (`<rect width="32" height="32" pointer-events="all">`) in SVG assets.
- ALWAYS purge bounding rects from icon packs and enforce runtime sanitization via `AnimationTemplateFactory.stripOuterBoxes()`.
- ALWAYS enforce `overflow: visible` on `<svg>` viewports so rotation or scale keyframes never clip at bounding boundaries.

**RULE 5.23: Continuous Ping-Pong Loops for Dual-State Interactive Icons.**
When supporting interactive dual-state morph animations without requiring manual click triggers:
- NEVER rely on forced synchronous reflows (`void el.offsetWidth`) or fragile click events (`begin="...click"`).
- ALWAYS transform dual-state animations into continuous W3C SMIL syncbase chains (`Master A: begin="0s;cf_lb.end+0.8s"`, `Master B: begin="cf_la.end+0.8s"`).
- ALWAYS use an `IntersectionObserver` with fresh template node cloning (`wakeElement`) to recover broken Chromium syncbases when elements re-enter the visible viewport.

**RULE 5.24: Dynamic Pack Lists, Settled Provisioning & Virtualized Icon Grids.**
- **Installed-Only Priority Lists**: Priority hierarchy UIs must dynamically filter to only installed/active packs (`getInstalledPackIds()`), never statically listing uninstalled packs. *(Incident #55)*
- **Settle Before Version Commit**: Background baseline pack downloads must settle (`Promise.all`) before committing `lastVersion` to settings. *(Incident #57)*
- **Obsidian-Compliant Virtual Grids**: Large icon grids in modals/settings must use `VirtualizedIconGrid` with `this.viewportEl.createDiv()` (`obsidianmd/prefer-create-el`), `setCssProps()` for dynamic height variables, and specificity-based CSS (no `!important` in `styles.css`).

---

## 6. CI/CD & Release Pipeline

**RULE 6.1: GitHub Attestation requires explicit predicate configuration.**
`actions/attest@v1` requires both an explicit `predicate-type` (matching SLSA spec, e.g., `https://slsa.dev/provenance/v1.0`) AND a `predicate-path`. *(Incident #11)*

**RULE 6.2: Release creation requires `contents: write` permission.**
While `read` is sufficient for building and attesting, `write` is mandatory for creating GitHub Releases and generating notes. Standardize release tags to semantic version only (e.g., `5.0.2`). *(Incident #11)*

---

## Appendix: Incident Cross-Reference Table

| Rule | Incident(s) |
|------|-------------|
| 1.1 | #1 *(superseded by v5.0.0 Zero-DOM)*, #7 *(superseded)* |
| 1.2 | #5, #28 *(Zero-DOM)* |
| 1.3 | #24, #25, #26 |
| 1.4 | #4 |
| 1.5 | #21 |
| 1.6 | #20 *(superseded)*, #28 *(Zero-DOM)* |
| 1.7 | #7 *(superseded)* |
| 1.8 | #9 |
| 1.9 | #8 |
| 1.10 | #30 *(Folder Notes)* |
| 1.11 | #36 *(SMIL Animation)* |
| 1.12 | #37 *(Container Scoping)* |
| 1.13 | #46 *(Canvas/Excalidraw Double Icon Isolation)* |
| 1.14 | #48 *(Notebook Navigator Container Slots)* |
| 1.15 | #51 *(Dual-Action Coexistence & Scoped Pseudo-Element Suppression)* |
| 1.16 | #51 *(Optical Scale Factor for Embedded SVG ViewBoxes)* |
| 1.17 | #59 *(Text Container Height & Sibling Margin Calibration for Animated Icons)* |
| 2.1 | #15 |
| 2.2 | #14 *(superseded)* |
| 2.3 | #24 |
| 2.4 | #15 |
| 2.5 | #18, #26 |
| 2.6 | #19 |
| 2.7 | #27 *(superseded)*, #28 *(Zero-DOM)*, #31 *(Keystroke O(1))* |
| 2.8 | #13 |
| 2.9 | #13 |
| 2.10 | #18, #35 *(Bounded LRU)* |
| 2.11 | #37 *(Filtered Events)* |
| 2.12 | #47 *(Zero-DOM Scanning on Scroll)* |
| 2.13 | #53 *(Zero-Cost High-Frequency Listener Early Exits)* |
| 2.14 | #53 *($O(1)$ Prefix Checks for Pack Classification)* |
| 2.15 | #57, #58 *(Parallel I/O, Monotonic Cache Versions & Cooperative Yielding)* |
| 3.1 | #16 |
| 3.2 | #10 |
| 3.3 | #6, #16 |
| 4.1 | #25 |
| 4.2 | #3 |
| 4.3 | #6 |
| 4.4 | #17 |
| 4.5 | #2 |
| 4.6 | #17 |
| 4.7 | #6 |
| 4.8 | #29 |
| 5.1 | #23 |
| 5.2 | #22 |
| 5.3 | #12, #23 |
| 5.4 | #12 |
| 5.5 | #23 |
| 5.6 | Post-localization refactor |
| 5.7 | #32 *(SMIL Animation)* |
| 5.8 | #33 *(Manual Priority)* |
| 5.9 | #35 *(Bounded LRU)* |
| 5.10 | #34 *(Atomic Clean)* |
| 5.11 | #39 *(Iconify ViewBox)* |
| 5.12 | #40 *(Strict Pack Prefix)* |
| 5.13 | #41 *(Folder Icon Fallback Chain)* |
| 5.14 | #42 *(Parent Folder Context Leak)* |
| 5.17 | #43 *(Collapse Indicator Color Decoupling)* |
| 5.19 | #45 *(Safe SVG Decoding & Stroke Integrity)*, #46 |
| 5.20 | #52 *(Deterministic Variety Seeding & Self-Healing Cache Invalidation)* |
| 5.21 | #53 *(Leak-Free Teardown & DOM Restoration)* |
| 5.24 | #55, #57 *(Dynamic Pack Lists, Settled Provisioning & Virtualized Grids)* |
| 6.1 | #11 |
| 6.2 | #11 |
