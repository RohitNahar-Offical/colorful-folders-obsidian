import { StyleResolver } from './core/StyleResolver';
import { getCurrentPalette, ColorResolver } from './core/ColorResolver';
import * as obsidian from "obsidian";
import {
  ColorfulFoldersSettings,
  FolderStyle,
  IColorfulFoldersPlugin,
} from "./common/types";
import { DEFAULT_SETTINGS, DEFAULT_ICON_PACK_ORDER, FEATURED_ICON_PACKS } from "./common/constants";
import { IconPackIndex } from './core/IconPackIndex';
import { NotebookNavigatorIntegration } from './integrations/NotebookNavigator';
import { GraphColorSync } from './integrations/GraphColorSync';
import { ColorPickerModal } from "./ui/modals/ColorPickerModal";
import { DividerModal } from "./ui/modals/DividerModal";
import { ColorfulFoldersSettingTab } from "./ui/SettingTab";
import { PasswordModal } from "./ui/modals/PasswordModal";
import { ChangelogModal } from "./ui/modals/ChangelogModal";
import { StyleGenerator } from "./core/StyleGenerator";
import { DividerManager } from "./core/DividerManager";
import { DOMObserverService } from "./services/DOMObserverService";
import { EventTrackerService } from "./services/EventTrackerService";
import { AdoptedStyleSheetService } from "./services/AdoptedStyleSheetService";
import { PluginLifecycleService } from "./services/PluginLifecycleService";
import { AnimatedIconService } from "./services/AnimatedIconService";
import { IconManager } from "./core/IconManager";
import { AIIconClassifier } from './integrations/AIIconClassifier';
import { EmbeddingModel } from './integrations/embedingmodel';
import { t } from './lang/helpers';
import { normalizeVaultPath, hashPassword } from './common/utils';
import { LRUCache } from './common/LRUCache';

declare module "obsidian" {
  interface Workspace {
    on(name: "window-open", callback: (win: unknown, doc: Document) => unknown, ctx?: unknown): obsidian.EventRef;
  }
}

export default class ColorfulFoldersPlugin
  extends obsidian.Plugin
  implements IColorfulFoldersPlugin {
  declare settings: ColorfulFoldersSettings;
  iconManager: IconManager;
  aiIconClassifier: AIIconClassifier;
  adoptedStyleSheetService: AdoptedStyleSheetService;

  iconCache: LRUCache<string, string> = new LRUCache<string, string>(1024);
  customFolderColorsMap: Map<string, FolderStyle> = new Map();
  _dividerTimeout: number | null = null;
  heatmapCache: Map<string, number> | null = null;
  folderCountCache: Map<string, { files: number; folders: number }> | null =
    null;
  folderSortCache: Map<string, number> | null = null;
  rootSortCache: Map<string, number> | null = null;
  parsedExclusionList: Set<string> | null = null;
  activePaletteCache: { palette: { rgb: string; hex: string }[] } | null = null;
  generateStylesDebounced: obsidian.Debouncer<[], void>;
  saveDataDebounced: obsidian.Debouncer<[], void>;
  localFileSystemIcons: Record<string, string> = {};
  localCustomIcons: Record<string, string> = {};
  userCustomIcons: Record<string, string> = {};
  _customIconsVersion: number = 0;
  cachedDocuments: Set<Document> = new Set();
  _abortStartupRender: boolean = false;
  _isUnloading: boolean = false;
  isSelfSavingSettings: boolean = false;
  private _selfSavingTimeout: number | null = null;
  lastSavedSettingsJson: string = '';
  lastGeneratedCss: string = '';

  embeddingModel: EmbeddingModel;
  domObserverService: DOMObserverService;
  animatedIconService: AnimatedIconService;
  eventTrackerService: EventTrackerService;
  dividerManager: DividerManager;
  styleGenerator: StyleGenerator;
  lifecycleService: PluginLifecycleService;
  isSyncingDividers: boolean = false;
  isDragging: boolean = false;
  isGeneratingStyles: boolean = false;
  hasPendingGenerateStyles: boolean = false;

  ribbonEl: HTMLElement | null = null;

  async onload() {
    try {
      await this.loadSettings();
      this.styleGenerator = new StyleGenerator(this);
      this.iconManager = new IconManager(this);
      this.animatedIconService = new AnimatedIconService(this);
      this.aiIconClassifier = new AIIconClassifier(this);
      this.embeddingModel = new EmbeddingModel(this);
      this.dividerManager = new DividerManager(this);
      this.domObserverService = new DOMObserverService(this);
      this.eventTrackerService = new EventTrackerService(this);
      this.adoptedStyleSheetService = new AdoptedStyleSheetService(this);
      this.lifecycleService = new PluginLifecycleService(this);

      // Document tracking initialization
      this.lifecycleService.initializeDocumentTracking();

      this.registerCustomIcons();
      this.registerCommands();

      this.addSettingTab(new ColorfulFoldersSettingTab(this.app, this));

      this.generateStylesDebounced = obsidian.debounce(
        () => {
          if (!this.isDragging) {
            void this.generateStyles();
          }
        },
        100,
        true
      );

      this.saveDataDebounced = obsidian.debounce(
        () => {
          void this.persistSettings();
        },
        1000, // 1-second trailing edge debounce for disk I/O
        false
      );

      this.refreshRibbon();
      this.eventTrackerService.registerEvents();

      // Invalidate caches on vault changes
      this.lifecycleService.registerVaultCacheEvents();

      this.cachedDocuments.forEach(doc => {
        try {
          doc.body.classList.toggle(
            "cf-show-hidden",
            this.settings.showHiddenItems,
          );
          doc.body.classList.toggle(
            "cf-wrap-metadata",
            Boolean(this.settings.wrapMetadata),
          );
        } catch {
          void 0;
        }
      });

      this.lifecycleService.onLayoutReady();
    } catch (err) {
      console.error("Colorful Folders: Exception in plugin onload", err as Error);
    }

    // Defer non-critical background checks (Blue Topaz optimization & Changelog modal) so plugin loads instantly
    window.setTimeout(() => {
      void (async () => {
        try {
          const optimized = await this.optimizeBlueTopazStyleSettings();
          if (optimized) {
            new obsidian.Notice(t("notice.blue_topaz_disabled"));
            void this.generateStyles();
          }
        } catch (err) {
          console.error("Colorful Folders: Failed to optimize Blue Topaz settings", err as Error);
        }

        // Check for first download or version update and ensure baseline icon packs exist
        const currentVersion = this.manifest.version;
        const isFirstRunOrVersionChange = !this.settings.lastVersion || this.settings.lastVersion !== currentVersion;

        if (isFirstRunOrVersionChange) {
          await this.loadLocalCustomIcons();
          let hasSimpleIcons = false;
          let hasTablerIcons = false;
          for (const k in this.localCustomIcons) {
            if (!hasSimpleIcons && (k.startsWith('simple-icons-') || k.startsWith('simple-') || k.startsWith('si-'))) hasSimpleIcons = true;
            if (!hasTablerIcons && (k.startsWith('tabler-') || k.startsWith('tb-'))) hasTablerIcons = true;
            if (hasSimpleIcons && hasTablerIcons) break;
          }
          if ((!hasSimpleIcons || !hasTablerIcons) && this.settings.customIcons) {
            for (const k in this.settings.customIcons) {
              if (!hasSimpleIcons && (k.startsWith('simple-icons-') || k.startsWith('simple-') || k.startsWith('si-'))) hasSimpleIcons = true;
              if (!hasTablerIcons && (k.startsWith('tabler-') || k.startsWith('tb-'))) hasTablerIcons = true;
              if (hasSimpleIcons && hasTablerIcons) break;
            }
          }

          if (!hasSimpleIcons || !hasTablerIcons) {
            try {
              let downloadedAny = false;
              if (!hasSimpleIcons && !hasTablerIcons) {
                await Promise.all([
                  this.autoDownloadPack("https://raw.githubusercontent.com/iconify/icon-sets/master/json/simple-icons.json", "simple-icons", true),
                  this.autoDownloadPack("https://raw.githubusercontent.com/iconify/icon-sets/master/json/tabler.json", "tabler", true)
                ]);
                downloadedAny = true;
              } else if (!hasSimpleIcons) {
                await this.autoDownloadPack("https://raw.githubusercontent.com/iconify/icon-sets/master/json/simple-icons.json", "simple-icons", true);
                downloadedAny = true;
              } else if (!hasTablerIcons) {
                await this.autoDownloadPack("https://raw.githubusercontent.com/iconify/icon-sets/master/json/tabler.json", "tabler", true);
                downloadedAny = true;
              }
              if (downloadedAny) {
                // Ensure priority is set to Custom > Simple Icons > Lucide > Tabler > ...
                const basePacks = ['custom', 'simple-icons', 'lucide', 'tabler'];
                const currentOrder = this.settings.iconPackPriorityOrder || DEFAULT_ICON_PACK_ORDER;
                const remaining = currentOrder.filter(p => !basePacks.includes(p) && p !== 'emoji');
                this.settings.iconPackPriorityOrder = [...basePacks, ...remaining, 'emoji'];
                this.iconCache?.clear();
                this.iconManager?.invalidateCategoryCache();
                this.animatedIconService?.invalidateCache();
                this.registerCustomIcons();
                void this.generateStyles();
                new obsidian.Notice("Colorful Folders: Downloaded baseline icon packs (Simple Icons & Tabler).", 4000);
              }
            } catch (err) {
              console.warn("Colorful Folders: Baseline icon pack auto-download deferred:", err);
            }
          }

          this.settings.lastVersion = currentVersion;
          await this.saveSettings();

          // Show the collective changelog (Fetched from GitHub)
          await this.openChangelogModal();
        }
      })();
    }, 1000);
  }

  getStyle(path: string): FolderStyle | null {
    return StyleResolver.getStyle(this, path);
  }

  getActivePalette(_isDark?: boolean): { rgb: string; hex: string }[] {
    return getCurrentPalette(this.settings, null, "").palette;
  }

  processDividers(): void {
    this.dividerManager.syncDividers();
  }

  initializeStyles() {
    this.adoptedStyleSheetService.initializeStyles();
  }

  private async getAllSvgFiles(dir: string): Promise<string[]> {
    const adapter = this.app.vault.adapter;
    const results: string[] = [];
    if (!(await adapter.exists(dir))) return results;

    const list = await adapter.list(dir);
    for (const file of list.files) {
      if (file.toLowerCase().endsWith('.svg')) {
        results.push(file);
      }
    }
    if (list.folders.length > 0) {
      const subFolderResults = await Promise.all(
        list.folders.map((folder) => this.getAllSvgFiles(folder))
      );
      for (const subFiles of subFolderResults) {
        results.push(...subFiles);
      }
    }
    return results.sort((a, b) => a.localeCompare(b));
  }

  async loadLocalIcons() {
    try {
      const adapter = this.app.vault.adapter;
      const iconsPath = `${this.app.vault.configDir}/icons`;
      if (!(await adapter.exists(iconsPath))) {
        this.localFileSystemIcons = {};
        return;
      }
      const svgFiles = await this.getAllSvgFiles(iconsPath);
      if (svgFiles.length === 0) {
        this.localFileSystemIcons = {};
        return;
      }

      this.localFileSystemIcons = {};
      const normIconsPath = normalizeVaultPath(iconsPath);
      const iconReads = svgFiles.map(async (file) => {
        const normFile = normalizeVaultPath(file);
        const relPath = normFile.startsWith(normIconsPath) ? normFile.substring(normIconsPath.length + 1) : normFile;
        const content = await adapter.read(file);
        return { relPath, content };
      });
      const readResults = await Promise.all(iconReads);
      readResults.sort((a, b) => a.relPath.localeCompare(b.relPath));

      for (const { relPath, content } of readResults) {
        const parts = relPath.split(/[/\\]/);
        const filename = parts[parts.length - 1].slice(0, -4);
        const lowerFilename = filename.toLowerCase();

        const relNoExt = relPath.slice(0, -4);
        const hyphenated = relNoExt.toLowerCase().replace(/[\s_]+/g, '-').replace(/[/\\]/g, '-');
        this.localFileSystemIcons[hyphenated] = content;

        if (parts.length > 1) {
          const packName = parts[0].toLowerCase().replace(/[\s_]+/g, '-');
          const packFilename = `${packName}-${lowerFilename}`;
          this.localFileSystemIcons[packFilename] = content;

          if (packName.includes('simple') || packName === 'si') {
            this.localFileSystemIcons[`si-${lowerFilename}`] = content;
            this.localFileSystemIcons[`simple-${lowerFilename}`] = content;
          }
          if (packName.includes('font') || packName.includes('awesome') || packName.startsWith('fa')) {
            this.localFileSystemIcons[`fa-${lowerFilename}`] = content;
            this.localFileSystemIcons[`fas-${lowerFilename}`] = content;
            this.localFileSystemIcons[`far-${lowerFilename}`] = content;
            this.localFileSystemIcons[`fab-${lowerFilename}`] = content;
          }
          if (packName.includes('remix') || packName.startsWith('ri')) {
            this.localFileSystemIcons[`ri-${lowerFilename}`] = content;
            this.localFileSystemIcons[`remix-${lowerFilename}`] = content;
          }
          if (packName.includes('tabler') || packName.startsWith('tb')) {
            this.localFileSystemIcons[`tb-${lowerFilename}`] = content;
          }
          if (packName.includes('material') || packName.startsWith('mdi')) {
            this.localFileSystemIcons[`mdi-${lowerFilename}`] = content;
          }
          if (!this.localFileSystemIcons[lowerFilename]) {
            this.localFileSystemIcons[lowerFilename] = content;
          }
        } else {
          this.localFileSystemIcons[lowerFilename] = content;
        }

        if (this.iconManager) {
          this.iconManager.preNormalizeIcon(hyphenated, content);
          this.iconManager.preNormalizeIcon(lowerFilename, content);
        }
      }

      if (this.iconManager) {
        this.iconManager.invalidateCategoryCache();
      }
      this.generateStylesDebounced();
    } catch (e) {
      console.error("Colorful Folders: Failed to load local icons", e as Error);
    }
  }

  initStaircaseStyleStripper() {
    console.debug("Starting style-stripper script...");

    const win = window as unknown as Window & { _testerObserver?: MutationObserver };
    if (win._testerObserver) {
      win._testerObserver.disconnect();
      console.debug("Disconnected previous observer.");
    }

    let isStripping = false;
    const stripStyle = (el: Element) => {
      if (el.hasAttribute("style")) {
        const parentTreeItem = el.closest(".tree-item, .nav-file, .nav-folder");

        const isHiddenFolderNote =
          el.matches('.is-folder-note-hidden, .fn-hidden, .folder-note-hidden') ||
          (parentTreeItem && parentTreeItem.matches('.is-folder-note-hidden, .fn-hidden, .folder-note-hidden'));

        if (isHiddenFolderNote) {
          return;
        }

        isStripping = true;
        el.removeAttribute("style");
        isStripping = false;
      }
    };

    // 1. Initial Pass: Strip immediately from all current items (File Explorer, Outline, Tag Pane)
    let totalStripped = 0;
    const itemsSelector = '.workspace-leaf-content[data-type="file-explorer"] .tree-item-self, ' +
      '.workspace-leaf-content[data-type="outline"] .tree-item-self, ' +
      '.workspace-leaf-content[data-type="tag"] .tree-item-self, ' +
      '.nav-files-container .tree-item-self, ' +
      '.outline-view .tree-item-self, ' +
      '.tag-container .tree-item-self';

    this.getOpenDocuments().forEach((doc) => {
      const items = doc.querySelectorAll(itemsSelector);
      items.forEach(stripStyle);
      totalStripped += items.length;
    });
    console.debug(`Stripped styles from ${totalStripped} existing items.`);

    // 2. Continuous Mutation Observer for React inline style re-injections
    win._testerObserver = new MutationObserver((mutations) => {
      if (isStripping) return;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === "attributes" && m.attributeName === "style") {
          const target = m.target as HTMLElement;
          if (target.classList?.contains("tree-item-self")) {
            stripStyle(target);
          }
        } else if (m.type === "childList") {
          for (let j = 0; j < m.addedNodes.length; j++) {
            const node = m.addedNodes[j];
            if (node.nodeType === Node.ELEMENT_NODE) {
              const el = node as HTMLElement;
              if (el.classList?.contains("tree-item-self")) {
                stripStyle(el);
              } else if (el.classList?.contains("tree-item") || el.classList?.contains("nav-folder") || el.classList?.contains("nav-file")) {
                const children = el.querySelectorAll?.(".tree-item-self");
                if (children) {
                  for (let k = 0; k < children.length; k++) {
                    stripStyle(children[k]);
                  }
                }
              }
            }
          }
        }
      }
    });

    const targetContainersSelector = '.workspace-leaf-content[data-type="file-explorer"], ' +
      '.workspace-leaf-content[data-type="outline"], ' +
      '.workspace-leaf-content[data-type="tag"], ' +
      '.nav-files-container, ' +
      '.outline-view, ' +
      '.tag-container';

    this.getOpenDocuments().forEach((doc) => {
      if (win._testerObserver) {
        const targets = doc.querySelectorAll(targetContainersSelector);
        if (targets.length > 0) {
          targets.forEach((el) => {
            win._testerObserver?.observe(el, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ["style"],
            });
          });
        }
      }
    });
  }

  onunload() {
    if (this._selfSavingTimeout !== null) {
      window.clearTimeout(this._selfSavingTimeout);
      this._selfSavingTimeout = null;
    }
    if (this._dividerTimeout !== null) {
      window.clearTimeout(this._dividerTimeout);
      this._dividerTimeout = null;
    }
    const win = window as unknown as Window & { _testerObserver?: MutationObserver };
    if (win._testerObserver) {
      win._testerObserver.disconnect();
      delete win._testerObserver;
    }
    this.lifecycleService.destroy();
  }

  cleanDividers() {
    activeDocument
      ?.querySelectorAll(".cf-has-divider")
      ?.forEach((el) => el.classList.remove("cf-has-divider"));
    this.dividerManager?.clean();
  }

  getIconsDirPath(): string {
    return `${this.app.vault.configDir}/plugins/colorful-folders/icons`;
  }

  private _localCustomIconsLoaded: boolean = false;
  private _loadLocalCustomIconsPromise: Promise<void> | null = null;

  isLocalCustomIconsLoaded(): boolean {
    return this._localCustomIconsLoaded;
  }

  async loadLocalCustomIcons(): Promise<void> {
    if (this._localCustomIconsLoaded) return;
    if (this._loadLocalCustomIconsPromise !== null) return this._loadLocalCustomIconsPromise;

    this._loadLocalCustomIconsPromise = (async () => {
      try {
        const adapter = this.app.vault.adapter;
        const iconsDir = this.getIconsDirPath();
        if (!(await adapter.exists(iconsDir))) {
          this.localCustomIcons = {};
          this.userCustomIcons = {};
          this._localCustomIconsLoaded = true;
          this._customIconsVersion++;
          return;
        }
        this.localCustomIcons = {};
        this.userCustomIcons = {};
        const listResult = await adapter.list(iconsDir);

        const jsonFiles = listResult.files.filter(f => f.endsWith('.json'));
        if (jsonFiles.length === 0) {
          this._localCustomIconsLoaded = true;
          this._customIconsVersion++;
          return;
        }

        // Collect known dedicated pack file prefixes (excluding custom-icons.json / custom.json)
        const dedicatedPackPrefixes: string[] = [];
        for (const filePath of jsonFiles) {
          const norm = filePath.replace(/\\/g, '/');
          const fileName = norm.split('/').pop() || '';
          if (fileName !== 'custom-icons.json' && fileName !== 'custom.json') {
            dedicatedPackPrefixes.push(fileName.replace(/\.json$/, '').toLowerCase());
          }
        }

        // Sort smallest files first (custom-icons.json first) so essential packs load fastest
        const filesWithSizes = await Promise.all(
          jsonFiles.map(async (filePath) => {
            try {
              const stat = await adapter.stat(filePath);
              const fileName = (filePath.replace(/\\/g, '/').split('/').pop() || '').toLowerCase();
              const isCustom = fileName === 'custom-icons.json' || fileName === 'custom.json';
              return { filePath, size: isCustom ? -1 : (stat?.size ?? 0) };
            } catch {
              return { filePath, size: 0 };
            }
          })
        );
        filesWithSizes.sort((a, b) => a.size - b.size);

        // Intern repeated large SVG strings (e.g. alias duplicates) to cut heap usage
        const svgInternPool = new Map<string, string>();
        let customIconsPruned = false;

        for (let fIdx = 0; fIdx < filesWithSizes.length; fIdx++) {
          if (this._isUnloading) return;
          const { filePath } = filesWithSizes[fIdx];

          let raw = '';
          try {
            raw = await adapter.read(filePath);
          } catch (e) {
            console.error(`Colorful Folders: Failed to read local icon file ${filePath}`, e);
            continue;
          }
          if (!raw) continue;

          try {
            const norm = filePath.replace(/\\/g, '/');
            const fileName = norm.split('/').pop() || '';
            const isCustomFile = fileName === 'custom-icons.json' || fileName === 'custom.json';
            const parsed = JSON.parse(raw) as Record<string, string>;
            raw = ''; // Allow GC of raw JSON string immediately

            if (parsed && typeof parsed === 'object') {
              for (const id in parsed) {
                let svg = parsed[id];
                if (typeof svg === 'string') {
                  if (svg.indexOf('\\"') !== -1) {
                    svg = svg.replace(/\\"/g, '"');
                  }
                  if (svg.length > 256) {
                    const existing = svgInternPool.get(svg);
                    if (existing !== undefined) {
                      svg = existing;
                    } else {
                      svgInternPool.set(svg, svg);
                    }
                  }
                }

                if (isCustomFile) {
                  const idLower = id.toLowerCase();
                  const belongsToPack = dedicatedPackPrefixes.some(
                    p => idLower.startsWith(`${p}-`) || idLower.startsWith(`${p}:`) || idLower.startsWith(`${p}_`)
                  );
                  if (belongsToPack) {
                    customIconsPruned = true;
                    continue;
                  }
                  this.userCustomIcons[id] = svg;
                }

                this.localCustomIcons[id] = svg;
              }
            }
          } catch (e) {
            console.error(`Colorful Folders: Failed to parse local icon file ${filePath}`, e);
          }

          // Yield between pack files so Obsidian's UI stays responsive
          if (fIdx < filesWithSizes.length - 1) {
            await new Promise<void>(resolve => window.setTimeout(resolve, 0));
          }
        }
        svgInternPool.clear();

        // Auto-heal: If custom-icons.json was contaminated with duplicate pack icons, re-save it cleanly!
        if (customIconsPruned) {
          const customPath = `${iconsDir}/custom-icons.json`;
          await adapter.write(customPath, JSON.stringify(this.userCustomIcons || {}));
          console.debug("Colorful Folders: Pruned duplicate pack icons from custom-icons.json");
        }

        this._localCustomIconsLoaded = true;
        this._customIconsVersion++;
        this.iconCache?.clear();
        this.iconManager?.invalidateCategoryCache();
        this.animatedIconService?.invalidateCache();
      } catch (e) {
        console.error("Colorful Folders: Error loading local custom icons", e);
      } finally {
        this._loadLocalCustomIconsPromise = null;
      }
    })();

    return this._loadLocalCustomIconsPromise;
  }

  addCustomIcon(id: string, svg: string): void {
    if (!this.userCustomIcons) this.userCustomIcons = {};
    if (!this.localCustomIcons) this.localCustomIcons = {};
    this.userCustomIcons[id] = svg;
    this.localCustomIcons[id] = svg;
    this._customIconsVersion++;
  }

  removeCustomIcon(id: string): void {
    if (this.userCustomIcons) delete this.userCustomIcons[id];
    if (this.localCustomIcons) delete this.localCustomIcons[id];
    if (this.settings?.customIcons) delete this.settings.customIcons[id];
    this._customIconsVersion++;
  }

  async saveLocalCustomIcons(): Promise<void> {
    try {
      const adapter = this.app.vault.adapter;
      const iconsDir = this.getIconsDirPath();
      if (!(await adapter.exists(iconsDir))) {
        await adapter.mkdir(iconsDir);
      }
      const customPath = `${iconsDir}/custom-icons.json`;
      // CRITICAL FIX: Only save user's personal custom icons, NEVER serialize installed packs!
      await adapter.write(customPath, JSON.stringify(this.userCustomIcons || {}));
      this.animatedIconService?.invalidateCache();
      this.iconCache?.clear();
    } catch (e) {
      console.error("Colorful Folders: Failed to save local custom icons", e);
    }
  }

  async removePackIcons(prefix: string): Promise<number> {
    let removedCount = 0;
    const targets = new Set<string>([prefix.toLowerCase()]);
    const feat = FEATURED_ICON_PACKS.find(
      (p) => p.prefix.toLowerCase() === prefix.toLowerCase() || p.packId.toLowerCase() === prefix.toLowerCase()
    );
    if (feat) {
      targets.add(feat.prefix.toLowerCase());
      targets.add(feat.packId.toLowerCase());
    }

    const isTargetMatch = (id: string): boolean => {
      const lower = id.toLowerCase();
      for (const t of targets) {
        if (
          IconPackIndex.matchesPackId(id, t) ||
          lower.startsWith(`${t}-`) ||
          lower.startsWith(`${t}:`) ||
          lower.startsWith(`${t}_`)
        ) {
          return true;
        }
      }
      return false;
    };

    for (const id in this.localCustomIcons) {
      if (isTargetMatch(id)) {
        delete this.localCustomIcons[id];
        removedCount++;
      }
    }
    if (this.settings.customIcons) {
      for (const id in this.settings.customIcons) {
        if (isTargetMatch(id)) {
          delete this.settings.customIcons[id];
        }
      }
    }
    if (this.localFileSystemIcons) {
      for (const id in this.localFileSystemIcons) {
        if (isTargetMatch(id)) {
          delete this.localFileSystemIcons[id];
        }
      }
    }
    const adapter = this.app.vault.adapter;
    const iconsDir = this.getIconsDirPath();
    for (const t of targets) {
      const candidates = [`${iconsDir}/${t}.json`];
      if (t === "bootstrap" || t === "bi") {
        candidates.push(`${iconsDir}/bi.json`, `${iconsDir}/bootstrap.json`);
      }
      if (t === "simple-icons" || t === "si") {
        candidates.push(`${iconsDir}/simple-icons.json`, `${iconsDir}/si.json`);
      }
      if (t === "tabler" || t === "tb") {
        candidates.push(`${iconsDir}/tabler.json`, `${iconsDir}/tb.json`);
      }
      if (t === "remix" || t === "ri") {
        candidates.push(`${iconsDir}/ri.json`, `${iconsDir}/remix.json`);
      }
      if (t === "font-awesome" || t === "fa") {
        candidates.push(
          `${iconsDir}/fa.json`,
          `${iconsDir}/font-awesome.json`,
          `${iconsDir}/fa-solid.json`,
          `${iconsDir}/fa-regular.json`
        );
      }
      for (const path of candidates) {
        if (await adapter.exists(path)) {
          try {
            await adapter.remove(path);
          } catch (e) {
            console.error(`Failed to remove ${path}`, e);
          }
        }
      }
    }
    const customPath = `${iconsDir}/custom-icons.json`;
    if (await adapter.exists(customPath)) {
      try {
        const raw = await adapter.read(customPath);
        const parsed = JSON.parse(raw) as Record<string, string>;
        let modified = false;
        for (const id in parsed) {
          if (isTargetMatch(id)) {
            delete parsed[id];
            modified = true;
          }
        }
        if (modified) {
          await adapter.write(customPath, JSON.stringify(parsed));
        }
      } catch {
        // ignore
      }
    }
    this.iconCache?.clear();
    this.iconManager?.invalidateCategoryCache();
    this.animatedIconService?.invalidateCache();
    this.registerCustomIcons();
    this._customIconsVersion++;
    await this.saveSettings();
    await this.generateStyles();
    this.animatedIconService?.syncAnimatedIcons();
    return removedCount;
  }

  async clearAllIconPacksAndCustomIcons(skipRefresh = false): Promise<void> {
    this.settings.customIcons = {};
    this.localCustomIcons = {};
    this.userCustomIcons = {};
    this.localFileSystemIcons = {};
    this._localCustomIconsLoaded = false;
    this._loadLocalCustomIconsPromise = null;
    this._customIconsVersion++;
    this.settings.iconPackPriorityOrder = [...DEFAULT_ICON_PACK_ORDER];
    this.iconCache?.clear();
    this.iconManager?.invalidateCategoryCache();
    this.animatedIconService?.invalidateCache();

    const adapter = this.app.vault.adapter;
    const clearDir = async (dirPath: string): Promise<void> => {
      if (!(await adapter.exists(dirPath))) return;
      try {
        const list = await adapter.list(dirPath);
        await Promise.all([
          ...list.files.map(async (file) => {
            try { await adapter.remove(file); } catch (e) { console.error(`Failed to delete ${file}`, e); }
          }),
          ...list.folders.map(async (folder) => {
            try { await adapter.rmdir(folder, true); } catch (e) { console.error(`Failed to delete ${folder}`, e); }
          })
        ]);
      } catch (e) {
        console.error(`Colorful Folders: Error listing ${dirPath}`, e);
      }
    };

    // Clear plugin icons dir & vault icons dir concurrently
    await Promise.all([
      clearDir(this.getIconsDirPath()),
      clearDir(`${this.app.vault.configDir}/icons`)
    ]);

    if (!skipRefresh) {
      this.registerCustomIcons();
      await this.saveSettings();
      await this.generateStyles();
      this.animatedIconService?.syncAnimatedIcons();
    }
  }

  async hardReset(): Promise<void> {
    // 1. Wipe all icon packs and custom icons in parallel (skip redundant refresh)
    await this.clearAllIconPacksAndCustomIcons(true);

    // 2. Reset settings to default factory values (lastVersion is empty string by default)
    this.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as ColorfulFoldersSettings;
    this.settings.lastVersion = "";

    // 3. Clear and re-sync internal maps and caches
    this.syncCustomFolderColorsMap();
    this.iconCache?.clear();
    this.iconManager?.invalidateCategoryCache();
    this.animatedIconService?.invalidateCache();

    // 4. Clean dividers and animated icon listeners
    this.cleanDividers();
    this.animatedIconService?.syncAnimatedIcons();

    // 5. Save clean settings and regenerate styles immediately (< 50ms)
    this.registerCustomIcons();
    await this.saveSettings();
    await this.generateStyles();

    // 6. Restore factory baseline icon packs (Simple Icons & Tabler) in the background
    void this.restoreBaselinePacksInBackground();
  }

  private async restoreBaselinePacksInBackground(): Promise<void> {
    try {
      await Promise.all([
        this.autoDownloadPack("https://raw.githubusercontent.com/iconify/icon-sets/master/json/simple-icons.json", "simple-icons", true),
        this.autoDownloadPack("https://raw.githubusercontent.com/iconify/icon-sets/master/json/tabler.json", "tabler", true)
      ]);
      const basePacks = ['custom', 'simple-icons', 'lucide', 'tabler'];
      const currentOrder = this.settings.iconPackPriorityOrder || DEFAULT_ICON_PACK_ORDER;
      const remaining = currentOrder.filter(p => !basePacks.includes(p) && p !== 'emoji');
      this.settings.iconPackPriorityOrder = [...basePacks, ...remaining, 'emoji'];
      this.iconCache?.clear();
      this.iconManager?.invalidateCategoryCache();
      this.animatedIconService?.invalidateCache();
      this.registerCustomIcons();
      await this.saveSettings();
      await this.generateStyles();
    } catch (err) {
      console.warn("Colorful Folders: Baseline icon pack restore deferred:", err);
    }
  }

  async loadSettings() {
    let loadedData: Partial<ColorfulFoldersSettings> | null = null;
    try {
      loadedData = ((await this.loadData()) as Partial<ColorfulFoldersSettings>) || null;
    } catch {
      loadedData = null;
    }

    if (!loadedData) {
      try {
        const dataPath = `${this.app.vault.configDir}/plugins/colorful-folders/data.json`;
        if (await this.app.vault.adapter.exists(dataPath)) {
          const raw = await this.app.vault.adapter.read(dataPath);
          if (raw && raw.trim().length > 0) {
            loadedData = JSON.parse(raw) as Partial<ColorfulFoldersSettings>;
          }
        }
      } catch (e) {
        console.error("Colorful Folders: Direct data.json fallback read failed", e);
      }
    }

    const data = loadedData || {};

    // Migration: Extract bloated customIcons from data.json to local JSON asset files (only on legacy upgrades)
    if (data.customIcons && Object.keys(data.customIcons).length > 0) {
      await this.loadLocalCustomIcons();
      Object.assign(this.localCustomIcons, data.customIcons);
      await this.saveLocalCustomIcons();
      data.customIcons = {};
      delete data.customIcons;
      void this.persistSettings(Object.assign({}, DEFAULT_SETTINGS, data, { customIcons: {} }));
    }

    // Migration for independent divider padding
    if (
      data.dividerLinePadding !== undefined &&
      data.dividerLinePaddingLeft === undefined
    ) {
      data.dividerLinePaddingLeft = data.dividerLinePadding;
      data.dividerLinePaddingRight = data.dividerLinePadding;
    }

    this.settings = Object.assign({} as ColorfulFoldersSettings, DEFAULT_SETTINGS, data, { customIcons: {} });
    if (this.settings.tagSyncEnabled === undefined) {
      this.settings.tagSyncEnabled = true;
    }
    if (Array.isArray(this.settings.iconPackPriorityOrder)) {
      let changed = false;
      for (const defaultPack of DEFAULT_ICON_PACK_ORDER) {
        if (!this.settings.iconPackPriorityOrder.includes(defaultPack)) {
          const emojiIdx = this.settings.iconPackPriorityOrder.indexOf('emoji');
          if (emojiIdx !== -1) {
            this.settings.iconPackPriorityOrder.splice(emojiIdx, 0, defaultPack);
          } else {
            this.settings.iconPackPriorityOrder.push(defaultPack);
          }
          changed = true;
        }
      }
      if (this.settings.iconPackPriorityOrder.includes('emoji') && this.settings.iconPackPriorityOrder[this.settings.iconPackPriorityOrder.length - 1] !== 'emoji') {
        this.settings.iconPackPriorityOrder = this.settings.iconPackPriorityOrder.filter(p => p !== 'emoji').concat(['emoji']);
        changed = true;
      }
      if (changed) {
        void this.persistSettings();
      }
    }
    if (this.settings.heatmapData) {
      this.heatmapCache = new Map(Object.entries(this.settings.heatmapData));
    }
    if (this.settings.vaultPassword) {
      if (!this.settings.vaultPasswordHash) {
        this.settings.vaultPasswordHash = await hashPassword(this.settings.vaultPassword);
      }
      delete this.settings.vaultPassword;
      void this.persistSettings();
    }
    this.syncRuntimeSettings();
    this.lastSavedSettingsJson = JSON.stringify(this.settings);
  }

  public syncRuntimeSettings(): void {
    ColorResolver.heatmapDays = this.settings.heatmapDays?.length ? this.settings.heatmapDays : [1, 3, 7, 15, 30];
    NotebookNavigatorIntegration.layout = { border: this.settings.nnRowBorder ?? -1, radius: this.settings.folderBorderRadius ?? 6, spacing: this.settings.rowSpacing ?? 2, weight: this.settings.folderTextWeight ?? 800 };
    this.syncNotebookNavigatorPairs();
    this.syncCustomFolderColorsMap();
    this.animatedIconService?.syncSettings();
    this.activePaletteCache = null;
    this.parsedExclusionList = new Set(
      (this.settings.exclusionList || "")
        .toLowerCase()
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    );
  }

  public syncNotebookNavigatorPairs(): void {
    NotebookNavigatorIntegration.activePairs.clear();
    const rawPairs = this.settings.palettePairs;
    if (rawPairs) {
      for (const hex in rawPairs) {
        if (Object.prototype.hasOwnProperty.call(rawPairs, hex)) {
          const p = rawPairs[hex];
          if (p && p.auto !== true && (p.text || p.icon)) {
            NotebookNavigatorIntegration.activePairs.set(hex.toLowerCase(), p);
          }
        }
      }
    }
  }

  public syncCustomFolderColorsMap(): void {
    this.customFolderColorsMap.clear();
    const custom = this.settings.customFolderColors || {};
    for (const path in custom) {
      if (Object.prototype.hasOwnProperty.call(custom, path)) {
        const style = custom[path];
        if (!style) continue;
        const styleObj: FolderStyle = typeof style === "string" ? { hex: style } : style;
        this.customFolderColorsMap.set(path, styleObj);
        const norm = normalizeVaultPath(path);
        if (norm !== path) {
          this.customFolderColorsMap.set(norm, styleObj);
        }
      }
    }
  }

  getCustomIcon(id: string): string | undefined {
    if (!id) return undefined;
    return (this.localCustomIcons && this.localCustomIcons[id]) || (this.settings?.customIcons && this.settings.customIcons[id]);
  }

  getCustomIconsMap(): Record<string, string> {
    if (!this.settings?.customIcons || Object.keys(this.settings.customIcons).length === 0) {
      return this.localCustomIcons || {};
    }
    return Object.assign({}, this.settings.customIcons, this.localCustomIcons);
  }

  // PERF FIX 3: Selective icon cache invalidation via version tracking.
  private _lastIconRulesKey = '';
  private _lastCustomIconsVersion = -1;
  private _lastCustomIconsRef: Record<string, string> | null = null;

  async saveSettings() {
    this.syncRuntimeSettings();
    const iconRulesChanged = (this.settings.customIconRules || '') !== this._lastIconRulesKey;
    const currentCustomIcons = this.getCustomIconsMap();
    const customIconsChanged =
      this._lastCustomIconsRef !== currentCustomIcons ||
      this._lastCustomIconsVersion !== this._customIconsVersion;
    const shouldClearIconCache = iconRulesChanged || customIconsChanged;

    if (this.heatmapCache) {
      this.settings.heatmapData = Object.fromEntries(this.heatmapCache);
    }

    // Keep customIcons empty in data.json to keep data.json lightweight (~5KB)
    this.settings.customIcons = {};
    this.saveDataDebounced();

    if (shouldClearIconCache) {
      this.iconCache.clear();
      this.iconManager.invalidateCategoryCache();
      this._lastIconRulesKey = this.settings.customIconRules || '';
      this._lastCustomIconsRef = currentCustomIcons;
      this._lastCustomIconsVersion = this._customIconsVersion;
    }
    this.animatedIconService?.invalidateCache();
    this.domObserverService?.initDividerObserver();

    this.generateStylesDebounced();
  }

  async persistSettings(dataToSave?: ColorfulFoldersSettings | Record<string, unknown>): Promise<void> {
    this.isSelfSavingSettings = true;
    if (this._selfSavingTimeout !== null) {
      window.clearTimeout(this._selfSavingTimeout);
      this._selfSavingTimeout = null;
    }
    try {
      const payload = dataToSave || this.settings;
      this.lastSavedSettingsJson = JSON.stringify(payload);
      await this.saveData(payload);
    } finally {
      this._selfSavingTimeout = window.setTimeout(() => {
        this.isSelfSavingSettings = false;
        this._selfSavingTimeout = null;
      }, 500);
    }
  }

  registerCustomIcons() {
    const doRegister = () => {
      const combined = this.getCustomIconsMap();
      const entries = Object.entries(combined);
      if (entries.length === 0) return;

      // Chunk icon registration into non-blocking idle batches to eliminate startup lag
      const registerBatch = (startIndex: number) => {
        const batchSize = 250;
        const end = Math.min(startIndex + batchSize, entries.length);
        for (let i = startIndex; i < end; i++) {
          const [id, svg] = entries[i];
          try {
            obsidian.addIcon(id, svg);
          } catch {
            // Ignore duplicate icon registration
          }
        }
        if (end < entries.length) {
          if (typeof window.requestIdleCallback === "function") {
            window.requestIdleCallback(() => registerBatch(end));
          } else {
            window.setTimeout(() => registerBatch(end), 50);
          }
        }
      };

      registerBatch(0);
    };

    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(doRegister);
    } else {
      window.setTimeout(doRegister, 1000);
    }
  }



  registerCommands() {
    this.addCommand({
      id: "open-color-picker",
      name: "Open color picker for current file",
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          if (!checking) new ColorPickerModal(this.app, this, file).open();
          return true;
        }
        return false;
      },
    });

    this.addCommand({
      id: "clear-current-style",
      name: "Clear style for current file",
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (file && this.settings.customFolderColors[file.path]) {
          if (!checking) {
            delete this.settings.customFolderColors[file.path];
            void this.saveSettings();
            new obsidian.Notice(t("notice.cleared_style_for"));
          }
          return true;
        }
        return false;
      },
    });

    this.addCommand({
      id: "add-divider-current",
      name: "Add/edit divider for current file",
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          if (!checking) {
            new DividerModal(this.app, this, file).open();
          }
          return true;
        }

        return false;
      },
    });

    this.addCommand({
      id: "remove-divider-current",
      name: "Remove divider for current file",
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          const style = StyleResolver.getStyle(this, file.path);
          if (style && style.hasDivider) {
            if (!checking) {
              style.hasDivider = false;
              void this.saveSettings();
              void this.generateStyles();
              this.dividerManager.syncDividers();
              new obsidian.Notice(t("notice.removed_divider_for"));
            }
            return true;
          }
        }
        return false;
      },
    });
    this.addCommand({
      id: "toggle-stealth-mode",
      name: "Toggle stealth mode",
      callback: () => {
        void this.toggleStealthMode();
      },
    });
    this.addCommand({
      id: "ai-suggest-icon",
      name: t("command.ai_suggest"),
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || this.aiIconClassifier.busy) return false;
        if (!checking) void this.aiIconClassifier.suggestIcon(file);
        return true;
      },
    });
    this.addCommand({
      id: "ai-auto-assign-icons",
      name: "AI auto-assign icons for vault",
      callback: () => {
        void this.aiIconClassifier.classifyVault();
      },
    });
  }

  async openChangelogModal(): Promise<void> {
    try {
      const currentVersion = this.manifest.version;
      let content = "";

      // 1. Fetch from GitHub main branch
      try {
        const mainUrl = `https://raw.githubusercontent.com/RohitNahar-Offical/colorful-folders-obsidian/main/version.md`;
        const response = await obsidian.requestUrl({ url: mainUrl });
        if (response.status === 200 && response.text) {
          content = response.text;
        }
      } catch {
        // network or branch unreachable
      }

      // 2. If main does not yet include notes for this version (e.g. during Development testing), fallback to Development branch
      if (!content || !content.includes(currentVersion)) {
        try {
          const devUrl = `https://raw.githubusercontent.com/RohitNahar-Offical/colorful-folders-obsidian/Development/version.md`;
          const devResponse = await obsidian.requestUrl({ url: devUrl });
          if (devResponse.status === 200 && devResponse.text) {
            content = devResponse.text;
          }
        } catch {
          // fallback failed
        }
      }

      if (content && content.trim().length > 0) {
        new ChangelogModal(this.app, content).open();
      }
    } catch (err) {
      console.error(
        "Colorful folders: failed to display changelog",
        err as Error
      );
    }
  }

  async toggleStealthMode() {
    const applyToggle = async () => {
      this.settings.showHiddenItems = !this.settings.showHiddenItems;
      await this.saveSettings();
      void this.generateStyles();
      new obsidian.Notice(
        `Stealth mode: ${this.settings.showHiddenItems ? "Ghost" : "Hidden"}`,
      );
    };

    const hasPassword = !!(this.settings.vaultPasswordHash || this.settings.vaultPassword);
    if (hasPassword && this.settings.isVaultLocked) {
      new PasswordModal(this.app, t("modal.password.title"), async (pass) => {
        const passHash = await hashPassword(pass);
        const matches = (this.settings.vaultPasswordHash && passHash === this.settings.vaultPasswordHash) ||
          (this.settings.vaultPassword && pass === this.settings.vaultPassword);
        if (matches) {
          this.settings.isVaultLocked = false;
          await applyToggle();
          return true;
        } else {
          new obsidian.Notice(t("notice.incorrect_password"));
          return false;
        }
      }).open();
    } else {
      await applyToggle();
    }
  }

  refreshRibbon() {
    if (this.ribbonEl) {
      this.ribbonEl.remove();
      this.ribbonEl = null;
    }
    if (this.settings.showRibbonIcon) {
      this.ribbonEl = this.addRibbonIcon(
        "eye-off",
        "Toggle stealth mode",
        () => {
          void this.toggleStealthMode();
        },
      );
    }
  }

  async optimizeBlueTopazStyleSettings(): Promise<boolean> {
    interface StyleSettingsManager {
      settings?: Record<string, unknown>;
      removeClasses(): void;
      save(): Promise<void>;
      initClasses(): void;
    }

    interface StyleSettingsPlugin {
      settingsManager?: StyleSettingsManager;
    }

    const vault = this.app.vault as obsidian.Vault & { getConfig?: (key: string) => unknown };
    const getConfigFn = typeof vault.getConfig === "function" ? vault.getConfig : null;
    const customCss = (this.app as obsidian.App & { customCss?: { theme?: string }; plugins?: { getPlugin?: (id: string) => StyleSettingsPlugin | null } }).customCss;
    const themeName = customCss?.theme || "";
    const rawTheme = getConfigFn ? (vault as { getConfig: (key: string) => unknown }).getConfig("cssTheme") : null;
    const currentTheme = (typeof rawTheme === "string" ? rawTheme : null) || themeName;
    if (!currentTheme || currentTheme.toLowerCase() !== "blue topaz") return false;

    const pluginsObj = (this.app as obsidian.App & { plugins?: { getPlugin?: (id: string) => StyleSettingsPlugin | null } }).plugins;
    if (!pluginsObj?.getPlugin) return false;
    const styleSettingsPlugin = pluginsObj.getPlugin("obsidian-style-settings");
    if (!styleSettingsPlugin) return false;

    const manager = styleSettingsPlugin?.settingsManager;
    if (!manager || !manager.settings) return false;

    let changed = false;

    if (manager.settings["blue-topaz-theme@@remove-file-icons"] !== true) {
      manager.settings["blue-topaz-theme@@remove-file-icons"] = true;
      changed = true;
    }

    if (manager.settings["blue-topaz-theme@@folder-icons"] !== false) {
      manager.settings["blue-topaz-theme@@folder-icons"] = false;
      changed = true;
    }

    if (manager.settings["blue-topaz-theme@@bt-toggle-colorful-folder"] !== false) {
      manager.settings["blue-topaz-theme@@bt-toggle-colorful-folder"] = false;
      changed = true;
    }

    if (manager.settings["blue-topaz-theme@@remove-arrow"] !== false) {
      manager.settings["blue-topaz-theme@@remove-arrow"] = false;
      changed = true;
    }

    if (changed) {
      manager.removeClasses();
      await manager.save();
      manager.initClasses();
      return true;
    }

    return false;
  }





  /** Publishes the auto contrast state and subfolder opacity on a window's <body> for themes to read. */
  applyThemeState(doc: Document) {
    const s = this.settings;
    doc.body.classList.toggle('cf-folder-auto', s.cfAutoContrast ?? true);
    doc.body.classList.toggle('cf-folder-auto-snap', s.cfAutoSnap ?? true);
    doc.body.setCssProps({
      '--cf-auto-steps': String(s.cfAutoSteps ?? 3),
      '--cf-auto-tolerance': String(s.cfAutoTolerance ?? 0),
      '--cf-subfolder-opacity': String(s.subfolderOpacity ?? 0.2),
    });
  }

  async generateStyles() {
    if (this._isUnloading) return;
    try {
      // Every open window (popouts included) gets the same theme-facing state.
      this.getOpenDocuments().forEach((doc) => this.applyThemeState(doc));
    } catch { /* no document body yet */ }
    if (this.isGeneratingStyles) {
      this.hasPendingGenerateStyles = true;
      return;
    }
    this.isGeneratingStyles = true;
    try {
      this.cachedDocuments.forEach((doc) => {
        doc.body.classList.toggle("cf-show-hidden", Boolean(this.settings.showHiddenItems));
        doc.body.classList.toggle("cf-wrap-metadata", Boolean(this.settings.wrapMetadata));
      });
      const css = await this.styleGenerator.generateCss();
      const cssChanged = this.lastGeneratedCss !== css;
      this.lastGeneratedCss = css;
      if (cssChanged) {
        this.adoptedStyleSheetService.updateStyles(css);
      }
      this.animatedIconService?.syncAnimatedIcons();
      this.domObserverService.syncTagPaneDataset();
      // Sync folder colors to Graph View groups if the feature is enabled
      if (this.settings.graphColorSync && !this.isDragging) {
        void GraphColorSync.syncGraphColors(this);
      }
    } catch (e) {
      console.error("Colorful Folders: Error during generateStyles", e as Error);
    } finally {
      this.isGeneratingStyles = false;
      if (this.hasPendingGenerateStyles && !this._isUnloading) {
        this.hasPendingGenerateStyles = false;
        this.generateStylesDebounced();
      }
    }
  }




  private _explorerContainersCache: HTMLElement[] | null = null;
  private _explorerContainersValid = false;

  getAllExplorerContainers(): HTMLElement[] {
    if (this._explorerContainersValid && this._explorerContainersCache) {
      return this._explorerContainersCache;
    }
    const containers = this.queryExplorerContainers();
    this._explorerContainersCache = containers;
    this._explorerContainersValid = true;
    return containers;
  }

  private queryExplorerContainers(): HTMLElement[] {
    const explorers: HTMLElement[] = [];
    const isMobile = obsidian.Platform.isMobile;
    const selector = isMobile
      ? ".nav-files-container, .tree-item-children, .view-content"
      : ".nav-files-container";

    this.app.workspace.iterateAllLeaves((leaf) => {
      if (!leaf || !leaf.view) return;
      const view = leaf.view as obsidian.View & {
        getViewType(): string;
        containerEl: HTMLElement;
      };
      if (
        typeof view.getViewType === 'function' &&
        (view.getViewType() === "file-explorer" ||
          view.getViewType() === "nav-files")
      ) {
        if (!view.containerEl) return;
        const container = view.containerEl.querySelector(selector) || (isMobile ? view.containerEl : null);
        if (container) explorers.push(container as HTMLElement);
      }
    });

    // Dividers are exclusively a native File Explorer feature.
    // Notebook Navigator containers are deliberately excluded here so the
    // divider pipeline (syncDividers, observer, clean) never sees NN DOM.
    return explorers;
  }

  invalidateExplorerContainersCache(): void {
    this._explorerContainersValid = false;
    this._explorerContainersCache = null;
  }



  async cleanUnusedStyles() {
    let count = 0;
    const keys = Object.keys(this.settings.customFolderColors);
    for (const path of keys) {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!file) {
        delete this.settings.customFolderColors[path];
        count++;
      }
    }
    if (count > 0) {
      await this.saveSettings();
      new obsidian.Notice(t("notice.cleaned_stale_entries"));
    } else {
      new obsidian.Notice(
        t("notice.no_stale_entries"),
      );
    }
  }

  getOpenDocuments(): Document[] {
    return Array.from(this.cachedDocuments);
  }

  async autoDownloadPack(url: string, prefix: string, skipRefresh = false): Promise<number> {
    let count = 0;
    const packIcons: Record<string, string> = {};
    const fetchUrl = async (targetUrl: string) => {
      const res = await obsidian.requestUrl({ url: targetUrl });
      const data = res.json as Record<string, unknown>;
      if (!data || typeof data !== 'object') return false;

      const icons = data.icons as Record<string, { width?: number; height?: number; left?: number; top?: number; body?: string }> | undefined;
      if (icons && typeof icons === 'object' && !Array.isArray(icons)) {
        const rawPrefix = typeof data.prefix === 'string' ? data.prefix : prefix;
        const packPrefix = rawPrefix.replace(/[^a-z0-9-_]/gi, '');
        const infoObj = (data.info && typeof data.info === 'object') ? (data.info as Record<string, unknown>) : null;
        const infoH = typeof infoObj?.height === 'number' ? infoObj.height : undefined;
        const infoW = typeof infoObj?.width === 'number' ? infoObj.width : undefined;
        const defaultDim = (packPrefix === 'bi' || packPrefix === 'bootstrap') ? 16 : 24;
        const commonW = typeof data.width === 'number' ? data.width : (infoW ?? infoH ?? defaultDim);
        const commonH = typeof data.height === 'number' ? data.height : (infoH ?? defaultDim);

        const processIcon = (name: string, iconData: { width?: number; height?: number; left?: number; top?: number; body?: string }) => {
          if (!name || typeof name !== 'string') return false;
          const cleanName = name.replace(/[^a-z0-9-_]/gi, '');
          if (!cleanName) return false;

          const id = `${packPrefix}-${cleanName}`;
          const w = typeof iconData.width === 'number' ? iconData.width : commonW;
          const h = typeof iconData.height === 'number' ? iconData.height : commonH;
          const l = typeof iconData.left === 'number' ? iconData.left : 0;
          const t = typeof iconData.top === 'number' ? iconData.top : 0;
          const body = iconData.body;

          if (!body || typeof body !== 'string') return false;

          const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${l} ${t} ${w} ${h}">${body}</svg>`;
          const cleanSvg = (body.includes('<script') || body.includes('javascript:') || body.includes('onload='))
            ? (this.iconManager ? this.iconManager.normalizeSvg(rawSvg, false) : rawSvg)
            : rawSvg;
          packIcons[id] = cleanSvg;
          this.localCustomIcons[id] = cleanSvg;
          count++;
          return true;
        };

        for (const [name, iconData] of Object.entries(icons)) {
          processIcon(name, iconData);
        }

        const aliases = data.aliases as Record<string, { parent: string; width?: number; height?: number; left?: number; top?: number; body?: string }> | undefined;
        if (aliases) {
          for (const [aliasName, aliasData] of Object.entries(aliases)) {
            const targetName = aliasData.parent;
            const targetData = icons[targetName];
            if (targetData) {
              const merged = { ...targetData, ...aliasData };
              processIcon(aliasName, merged);
            }
          }
        }

        if (Object.keys(packIcons).length > 0) {
          try {
            const adapter = this.app.vault.adapter;
            const iconsDir = this.getIconsDirPath();
            if (!(await adapter.exists(iconsDir))) {
              await adapter.mkdir(iconsDir);
            }
            const packPath = `${iconsDir}/${prefix}.json`;
            await adapter.write(packPath, JSON.stringify(packIcons));
          } catch (e) {
            console.error(`Colorful Folders: Failed to write pack file for ${prefix}`, e);
          }
        }
        return true;
      } else if (data && typeof data === 'object' && Array.isArray(data.icons)) {
        const rawPrefix = typeof data.prefix === 'string' ? data.prefix : prefix;
        const packPrefix = rawPrefix.replace(/[^a-z0-9-_]/gi, '') || prefix || 'custom';
        const items = data.icons as Array<{ id?: string; name?: string; svg?: string[] }>;
        for (const item of items) {
          const name = (item.id || item.name || '').replace(/[^a-z0-9-_]/gi, '');
          if (!name) continue;
          const id = `${packPrefix}-${name}`;
          if (item.svg && Array.isArray(item.svg) && item.svg[0]) {
            try {
              const svgRes = await obsidian.requestUrl({ url: item.svg[0] });
              let rawSvg = svgRes.text?.trim() || '';
              if (rawSvg.startsWith('<svg')) {
                rawSvg = rawSvg.replace(/stroke="rgb\(0,\s*0,\s*0\)"/gi, 'stroke="currentColor"');
                rawSvg = rawSvg.replace(/stroke="#000(000)?"/gi, 'stroke="currentColor"');
                const cleanSvg = this.iconManager ? this.iconManager.normalizeSvg(rawSvg, false) : rawSvg;
                packIcons[id] = cleanSvg;
                this.localCustomIcons[id] = cleanSvg;
                count++;
              }
            } catch {
              // continue
            }
          }
        }
        if (Object.keys(packIcons).length > 0) {
          try {
            const adapter = this.app.vault.adapter;
            const iconsDir = this.getIconsDirPath();
            if (!(await adapter.exists(iconsDir))) {
              await adapter.mkdir(iconsDir);
            }
            const packPath = `${iconsDir}/${prefix}.json`;
            await adapter.write(packPath, JSON.stringify(packIcons));
          } catch (e) {
            console.error(`Colorful Folders: Failed to write pack file for ${prefix}`, e);
          }
        }
        return true;
      } else if (data && typeof data === 'object' && !Array.isArray(data)) {
        for (const [id, rawSvg] of Object.entries(data as Record<string, string>)) {
          if (typeof rawSvg === 'string' && rawSvg.trim().startsWith('<svg')) {
            const cleanSvg = this.iconManager ? this.iconManager.normalizeSvg(rawSvg, false) : rawSvg;
            packIcons[id] = cleanSvg;
            this.localCustomIcons[id] = cleanSvg;
            count++;
          }
        }
        if (Object.keys(packIcons).length > 0) {
          try {
            const adapter = this.app.vault.adapter;
            const iconsDir = this.getIconsDirPath();
            if (!(await adapter.exists(iconsDir))) {
              await adapter.mkdir(iconsDir);
            }
            const packPath = `${iconsDir}/${prefix}.json`;
            await adapter.write(packPath, JSON.stringify(packIcons));
          } catch (e) {
            console.error(`Colorful Folders: Failed to write pack file for ${prefix}`, e);
          }
        }
        return true;
      }
      return false;
    };

    try {
      let success = false;
      try {
        success = await fetchUrl(url);
      } catch (err) {
        let isRawGithub = false;
        try {
          const parsedUrl = new URL(url);
          if (parsedUrl.hostname === 'raw.githubusercontent.com') {
            isRawGithub = true;
          }
        } catch {
          // ignore invalid URL
        }

        if (isRawGithub) {
          const cdnUrl = url.replace('https://raw.githubusercontent.com/', 'https://cdn.jsdelivr.net/gh/').replace('/master/', '@master/').replace('/main/', '@main/');
          console.debug(`Colorful Folders: Retrying download via CDN mirror ${cdnUrl}...`);
          success = await fetchUrl(cdnUrl);
        } else {
          throw err;
        }
      }

      if (success) {
        this._customIconsVersion++;
        if (!skipRefresh) {
          this.iconCache?.clear();
          this.iconManager?.invalidateCategoryCache();
          this.animatedIconService?.invalidateCache();
          this.registerCustomIcons();
          await this.saveSettings();
          void this.generateStyles();
        }
      }
      return count;
    } catch (e) {
      console.error(`Colorful Folders: Failed to download ${prefix} icons`, e as Error);
      throw e;
    }
  }

}
