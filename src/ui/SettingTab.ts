import * as obsidian from 'obsidian';
import { IColorfulFoldersPlugin } from '../common/types';
import { t } from '../lang/helpers';
import { GeneralSettingSection } from './settings/GeneralSettingSection';
import { FeaturesSettingSection } from './settings/FeaturesSettingSection';
import { IconSettingSection } from './settings/IconSettingSection';
import { AISettingSection } from './settings/AISettingSection';
import { PrivacySettingSection } from './settings/PrivacySettingSection';

export class ColorfulFoldersSettingTab extends obsidian.PluginSettingTab {
    plugin: IColorfulFoldersPlugin;
    activeTab: string;

    private generalSection: GeneralSettingSection;
    private featuresSection: FeaturesSettingSection;
    private iconSection: IconSettingSection;
    private aiSection: AISettingSection;
    private privacySection: PrivacySettingSection;

    constructor(app: obsidian.App, plugin: IColorfulFoldersPlugin) {
        super(app, plugin as unknown as obsidian.Plugin);
        this.plugin = plugin;
        this.activeTab = "gen";

        this.generalSection = new GeneralSettingSection(this.app, this.plugin, this);
        this.featuresSection = new FeaturesSettingSection(this.app, this.plugin, this);
        this.iconSection = new IconSettingSection(this.app, this.plugin, this);
        this.aiSection = new AISettingSection(this.app, this.plugin, this);
        this.privacySection = new PrivacySettingSection(this.app, this.plugin, this);
    }

    public makeCard(parent: HTMLElement, icon: string, title: string): HTMLElement {
        const card = parent.createDiv('cf-settings-card');
        const h = card.createDiv('cf-card-header');
        h.createSpan({ text: icon, cls: 'icon' });
        h.appendText(' ' + title);
        return card;
    }

    /**
     * Re-renders the settings tab while preserving user scroll position.
     * Dedicated internal refresh entrypoint for modular SettingSections.
     */
    public refresh(): void {
        this.renderContent();
    }

    /**
     * Imperatively renders the rich multi-tab settings UI.
     * Required for custom tabbed navigation, card layouts, RGB color pickers, and modal pickers.
     */
    public renderContent(): void {
        const rootEl = this.containerEl;
        const savedScrollTop = rootEl.scrollTop;
        this.iconSection.dispose();
        rootEl.empty();
        rootEl.addClass('colorful-folders-config');
        rootEl.setCssStyles({
            overflowX: 'hidden',
            boxSizing: 'border-box',
            maxWidth: '100%'
        });

        // Tab Bar (at the very top)
        const tabBar = rootEl.createDiv('cf-tab-bar');
        tabBar.setCssStyles({ marginTop: '12px', marginBottom: '24px' });

        const generalPanel = rootEl.createDiv();
        const intPanel = rootEl.createDiv();
        const iconPanel = rootEl.createDiv();
        const aiPanel = rootEl.createDiv();
        const sysPanel = rootEl.createDiv();

        generalPanel.setCssStyles({ display: 'block' });
        intPanel.setCssStyles({ display: 'none' });
        iconPanel.setCssStyles({ display: 'none' });
        aiPanel.setCssStyles({ display: 'none' });
        sysPanel.setCssStyles({ display: 'none' });

        const createTabBtn = (tabKey: string, iconId: string, label: string): HTMLElement => {
            const btn = tabBar.createEl("button", { cls: 'cf-tab-btn' });
            const iconSpan = btn.createSpan({ cls: 'cf-tab-icon' });
            obsidian.setIcon(iconSpan, iconId);
            btn.createSpan({ text: label });
            btn.onclick = () => setTab(tabKey);
            return btn;
        };

        const btnGen = createTabBtn("gen", "palette", t("settings.tab.general"));
        const btnInt = createTabBtn("int", "sparkles", t("settings.tab.features"));
        const btnIcon = createTabBtn("icon", "smile", t("settings.tab.icons"));
        const btnAI = createTabBtn("ai", "bot", t("settings.tab.ai"));
        const btnSys = createTabBtn("sys", "shield-check", t("settings.tab.privacy"));

        const renderedTabs = new Set<string>();
        const setTab = (tabKey: string) => {
            this.activeTab = tabKey;
            generalPanel.setCssStyles({ display: (tabKey === "gen" ? "block" : "none") });
            intPanel.setCssStyles({ display: (tabKey === "int" ? "block" : "none") });
            iconPanel.setCssStyles({ display: (tabKey === "icon" ? "block" : "none") });
            aiPanel.setCssStyles({ display: (tabKey === "ai" ? "block" : "none") });
            sysPanel.setCssStyles({ display: (tabKey === "sys" ? "block" : "none") });

            btnGen.toggleClass('is-active', tabKey === "gen");
            btnInt.toggleClass('is-active', tabKey === "int");
            btnIcon.toggleClass('is-active', tabKey === "icon");
            btnAI.toggleClass('is-active', tabKey === "ai");
            btnSys.toggleClass('is-active', tabKey === "sys");

            if (renderedTabs.has(tabKey)) return;
            if (tabKey === "gen") {
                try { this.generalSection.render(generalPanel); renderedTabs.add(tabKey); } catch (e) { console.error("Colorful Folders: Error rendering General section", e as Error); }
            } else if (tabKey === "int") {
                try { this.featuresSection.render(intPanel); renderedTabs.add(tabKey); } catch (e) { console.error("Colorful Folders: Error rendering Features section", e as Error); }
            } else if (tabKey === "icon") {
                try { this.iconSection.render(iconPanel); renderedTabs.add(tabKey); } catch (e) { console.error("Colorful Folders: Error rendering Icon section", e as Error); }
            } else if (tabKey === "ai") {
                try { this.aiSection.render(aiPanel); renderedTabs.add(tabKey); } catch (e) { console.error("Colorful Folders: Error rendering AI section", e as Error); }
            } else if (tabKey === "sys") {
                try { this.privacySection.render(sysPanel); renderedTabs.add(tabKey); } catch (e) { console.error("Colorful Folders: Error rendering Privacy section", e as Error); }
            }
        };

        setTab(this.activeTab || "gen");

        if (savedScrollTop > 0) {
            window.requestAnimationFrame(() => {
                rootEl.scrollTop = savedScrollTop;
            });
        }
    }

    override display(): void {
        this.renderContent();
    }

    override hide(): void {
        this.iconSection.dispose();
    }

    async processIconData(data: Record<string, unknown>): Promise<number> {
        let count = 0;
        const icons = data.icons as Record<string, { width?: number; height?: number; left?: number; top?: number; body?: string }> | undefined;
        if (icons && (data.prefix || data.info)) {
            const prefix = (data.prefix as string) || "cf";
            const infoObj = (data.info && typeof data.info === 'object') ? (data.info as Record<string, unknown>) : null;
            const infoH = typeof infoObj?.height === 'number' ? infoObj.height : undefined;
            const infoW = typeof infoObj?.width === 'number' ? infoObj.width : undefined;
            const defaultDim = (prefix === 'bi' || prefix === 'bootstrap') ? 16 : 24;
            const commonW = (data.width as number) || infoW || infoH || defaultDim;
            const commonH = (data.height as number) || infoH || defaultDim;

            const processIcon = (name: string, iconData: { width?: number; height?: number; left?: number; top?: number; body?: string }) => {
                const id = `${prefix}-${name}`;
                const w = iconData.width || commonW;
                const h = iconData.height || commonH;
                const l = iconData.left || 0;
                const tVal = iconData.top || 0;
                let body = iconData.body || "";
                if (!body) return;

                if (!body.includes('fill=') && !body.includes('stroke=')) {
                    body = `<g fill="currentColor">${body}</g>`;
                }

                const viewBox = `${l} ${tVal} ${w} ${h}`;
                const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="24" height="24">${body}</svg>`;
                const cleanSvg = this.plugin.iconManager ? this.plugin.iconManager.normalizeSvg(rawSvg, false) : rawSvg;

                if (!this.plugin.localCustomIcons) this.plugin.localCustomIcons = {};
                this.plugin.localCustomIcons[id] = cleanSvg;
                packIcons[id] = cleanSvg;
                count++;
            };

            const packIcons: Record<string, string> = {};
            for (const [name, iconData] of Object.entries(icons)) {
                processIcon(name, iconData);
            }

            // Write full icon pack to its own dedicated file: icons/{prefix}.json
            if (Object.keys(packIcons).length > 0) {
                try {
                    const adapter = this.plugin.app.vault.adapter;
                    const iconsDir = this.plugin.getIconsDirPath();
                    if (!(await adapter.exists(iconsDir))) await adapter.mkdir(iconsDir);
                    await adapter.write(`${iconsDir}/${prefix}.json`, JSON.stringify(packIcons));
                } catch (e) {
                    console.error(`Colorful Folders: Failed to save pack file for ${prefix}`, e);
                }
            }
        } else if (typeof data === "object" && data !== null) {
            for (const [key, value] of Object.entries(data)) {
                if (typeof value === "string" && value.trim().startsWith("<svg")) {
                    this.plugin.addCustomIcon(key, value.trim());
                    count++;
                }
            }
            if (count > 0) {
                await this.plugin.saveLocalCustomIcons();
            }
        }

        if (count > 0) {
            await this.plugin.saveLocalCustomIcons();
            this.plugin.registerCustomIcons();
            await this.plugin.saveSettings();
        }
        return count;
    }

    async importUrl(url: string): Promise<void> {
        try {
            new obsidian.Notice(t("notice.fetching_icon_pack", { url }));
            const res = await obsidian.requestUrl({ url });
            const data = res.json as Record<string, unknown>;
            const count = await this.processIconData(data);
            if (count > 0) {
                new obsidian.Notice(t("notice.import_success", { count }));
                this.refresh();
            } else {
                new obsidian.Notice(t("notice.no_valid_svg_icons"));
            }
        } catch (e) {
            const msg = (e as Error)?.message || String(e);
            new obsidian.Notice(t("notice.failed_import_icon_pack", { msg }), 6000);
            console.error("Colorful Folders: URL Import failed", e as Error);
        }
    }
}
