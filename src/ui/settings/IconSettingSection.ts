import * as obsidian from 'obsidian';
import { SettingSection } from './SettingSection';
import { t, TranslationKey } from '../../lang/helpers';
import { IconPickerModal } from '../modals/IconPickerModal';
import { DEFAULT_ICON_PACK_ORDER, FEATURED_ICON_PACKS } from '../../common/constants';
import { AutoIconsTagMode } from '../../common/types';
import { IconPackIndex } from '../../core/IconPackIndex';
import { IconRuleSet } from '../../core/IconRuleSet';
import { LRUCache } from '../../common/LRUCache';
import { VirtualizedIconGrid } from '../components/VirtualizedIconGrid';

export class IconSettingSection extends SettingSection {
    private virtualGrid: VirtualizedIconGrid<[string, string]> | null = null;
    private searchTimeout: number | null = null;

    public override dispose(): void {
        if (this.searchTimeout !== null) {
            window.clearTimeout(this.searchTimeout);
            this.searchTimeout = null;
        }
        this.virtualGrid?.destroy();
        this.virtualGrid = null;
    }

    render(containerEl: HTMLElement): void {
        this.dispose();

        // 🤖 Automation Engine Card
        const autoCard = this.settingTab.makeCard(containerEl, "🤖", "Automation engine");
        new obsidian.Setting(autoCard)
            .setName(t("settings.auto_icons.name"))
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.autoIcons)
                .onChange(async (value) => {
                    this.plugin.settings.autoIcons = value;
                    await this.plugin.saveSettings();
                    this.plugin.generateStylesDebounced();

                    this.refreshTab();
                }));

        // 🏆 Icon Pack Priority Ranking Card
        const priorityCard = this.settingTab.makeCard(containerEl, "🏆", "Icon pack priority hierarchy");
        const priorityDesc = priorityCard.createEl('p', {
            text: "Re-order the priority of all icon packs relative to each other. When resolving icons for auto-matching or AI classification, higher-ranked packs take precedence over lower-ranked packs."
        });
        priorityDesc.setCssStyles({ fontSize: "0.85em", color: "var(--text-muted)", marginBottom: "12px" });

        const computeInstalledPackCounts = (): Map<string, number> => {
            const counts = new Map<string, number>();
            const seen = new Set<string>();
            const tally = (dict?: Record<string, string>) => {
                if (!dict) return;
                for (const id in dict) {
                    if (!seen.has(id)) {
                        seen.add(id);
                        const pfx = IconPackIndex.getPackPrefix(id);
                        counts.set(pfx, (counts.get(pfx) || 0) + 1);
                    }
                }
            };
            tally(this.plugin.localCustomIcons);
            tally(this.plugin.localFileSystemIcons);
            if (this.plugin.settings?.customIcons) {
                tally(this.plugin.settings.customIcons);
            }
            return counts;
        };

        const getInstalledPackIds = (): Set<string> => {
            const counts = computeInstalledPackCounts();
            const installed = new Set<string>(['custom', 'lucide']);
            for (let i = 0; i < FEATURED_ICON_PACKS.length; i++) {
                const p = FEATURED_ICON_PACKS[i];
                if ((counts.get(p.prefix) || counts.get(p.packId) || 0) > 0) {
                    installed.add(p.packId);
                }
            }
            installed.add('emoji');
            return installed;
        };

        const packLabels: Record<string, string> = {
            'custom': 'Custom User Icons & Brand Overrides',
            'lucide': 'Lucide Icons (Default Modern UI)',
            'emoji': 'Native Emojis (System Unicode)'
        };
        for (const p of FEATURED_ICON_PACKS) {
            packLabels[p.packId] = p.label;
            packLabels[p.prefix] = p.label;
        }

        const listContainer = priorityCard.createDiv();
        listContainer.setCssStyles({
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            marginBottom: "12px",
            backgroundColor: "var(--background-secondary-alt)",
            padding: "10px",
            borderRadius: "8px",
            border: "1px solid var(--border-color)"
        });

        const renderPackPriorityList = () => {
            listContainer.empty();
            const installedPackIds = getInstalledPackIds();

            // Filter existing order to strictly retain ONLY installed packs
            let order = (this.plugin.settings.iconPackPriorityOrder || DEFAULT_ICON_PACK_ORDER)
                .filter(packKey => installedPackIds.has(packKey));

            // Append any newly installed packs not yet in the user's order (before emoji)
            for (const defaultPack of DEFAULT_ICON_PACK_ORDER) {
                if (installedPackIds.has(defaultPack) && !order.includes(defaultPack)) {
                    const emojiIdx = order.indexOf('emoji');
                    if (emojiIdx !== -1) {
                        order.splice(emojiIdx, 0, defaultPack);
                    } else {
                        order.push(defaultPack);
                    }
                }
            }
            for (const installedPack of Array.from(installedPackIds)) {
                if (!order.includes(installedPack)) {
                    const emojiIdx = order.indexOf('emoji');
                    if (emojiIdx !== -1) {
                        order.splice(emojiIdx, 0, installedPack);
                    } else {
                        order.push(installedPack);
                    }
                }
            }

            if (order.includes('emoji') && order[order.length - 1] !== 'emoji') {
                order = order.filter(p => p !== 'emoji').concat(['emoji']);
            }

            this.plugin.settings.iconPackPriorityOrder = [...order];

            order.forEach((packKey, index) => {
                const row = listContainer.createDiv();
                row.setCssStyles({
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    backgroundColor: "var(--background-primary)",
                    borderRadius: "6px",
                    border: "1px solid var(--background-modifier-border)"
                });

                const leftInfo = row.createDiv();
                leftInfo.setCssStyles({ display: "flex", alignItems: "center", gap: "10px" });

                const badge = leftInfo.createSpan({ text: `#${index + 1}` });
                badge.setCssStyles({
                    fontWeight: "bold",
                    fontSize: "0.85em",
                    color: index === 0 ? "var(--interactive-accent)" : "var(--text-muted)",
                    minWidth: "24px"
                });

                const label = leftInfo.createSpan({ text: packLabels[packKey] || packKey });
                label.setCssStyles({ fontSize: "0.9em", fontWeight: index === 0 ? "600" : "normal" });

                const btnGroup = row.createDiv();
                btnGroup.setCssStyles({ display: "flex", gap: "4px" });

                const upBtn = btnGroup.createEl("button", { text: "▲" });
                upBtn.setCssStyles({ padding: "2px 8px", fontSize: "0.8em" });
                upBtn.disabled = index === 0;
                upBtn.onclick = () => {
                    if (index > 0) {
                        const temp = order[index];
                        order[index] = order[index - 1];
                        order[index - 1] = temp;
                        this.plugin.settings.iconPackPriorityOrder = [...order];
                        renderPackPriorityList();
                        this.plugin.iconManager?.invalidateCategoryCache();
                        this.plugin.generateStylesDebounced();
                        void this.plugin.saveSettings();
                    }
                };

                const downBtn = btnGroup.createEl("button", { text: "▼" });
                downBtn.setCssStyles({ padding: "2px 8px", fontSize: "0.8em" });
                downBtn.disabled = index === order.length - 1;
                downBtn.onclick = () => {
                    if (index < order.length - 1) {
                        const temp = order[index];
                        order[index] = order[index + 1];
                        order[index + 1] = temp;
                        this.plugin.settings.iconPackPriorityOrder = [...order];
                        renderPackPriorityList();
                        this.plugin.iconManager?.invalidateCategoryCache();
                        this.plugin.generateStylesDebounced();
                        void this.plugin.saveSettings();
                    }
                };
            });
        };

        renderPackPriorityList();

        new obsidian.Setting(priorityCard)
            .setName("Reset pack priority order")
            .setDesc("Restore all icon pack priorities to their default factory ranking.")
            .addButton(btn => btn
                .setButtonText("Reset priority order")
                .onClick(async () => {
                    const installedPackIds = getInstalledPackIds();
                    let resetOrder = DEFAULT_ICON_PACK_ORDER.filter(p => installedPackIds.has(p));
                    for (const installedPack of Array.from(installedPackIds)) {
                        if (!resetOrder.includes(installedPack)) {
                            const emojiIdx = resetOrder.indexOf('emoji');
                            if (emojiIdx !== -1) {
                                resetOrder.splice(emojiIdx, 0, installedPack);
                            } else {
                                resetOrder.push(installedPack);
                            }
                        }
                    }
                    if (resetOrder.includes('emoji') && resetOrder[resetOrder.length - 1] !== 'emoji') {
                        resetOrder = resetOrder.filter(p => p !== 'emoji').concat(['emoji']);
                    }
                    this.plugin.settings.iconPackPriorityOrder = [...resetOrder];
                    renderPackPriorityList();
                    this.plugin.iconManager?.invalidateCategoryCache();
                    this.plugin.generateStylesDebounced();
                    await this.plugin.saveSettings();
                }));

        // 🎬 Animated Icon Playback Card
        const animCard = this.settingTab.makeCard(containerEl, "🎬", "Animated icon playback");
        const animDesc = animCard.createEl('p', {
            text: "Control playback behavior and animation speed across all animated icons in the File Explorer and Notebook Navigator."
        });
        animDesc.setCssStyles({ fontSize: "0.85em", color: "var(--text-muted)", marginBottom: "12px" });

        new obsidian.Setting(animCard)
            .setName("Playback mode")
            .setDesc("Choose whether animated icons loop continuously or play once and replay when scrolled back into view.")
            .addDropdown(dropdown =>
                dropdown
                    .addOption("play-once-on-scroll", "Play once & replay on scroll")
                    .addOption("continuous", "Continuous loop")
                    .setValue(this.plugin.settings.animatedIconPlaybackMode ?? "play-once-on-scroll")
                    .onChange(async (value) => {
                        this.plugin.settings.animatedIconPlaybackMode = value === "continuous" ? "continuous" : "play-once-on-scroll";
                        await this.plugin.saveSettings();
                        this.plugin.animatedIconService?.syncSettings();
                    })
            );

        const currentSpeed = this.plugin.settings.animationSpeed ?? 0.5;
        const speedSetting = new obsidian.Setting(animCard)
            .setName("Animation speed")
            .setDesc(`Scale all icon timers proportionally (${currentSpeed}x).`);

        speedSetting.addSlider(slider =>
            slider
                .setLimits(0.25, 2.5, 0.05)
                .setValue(currentSpeed)
                .onChange(async (value) => {
                    const rounded = Math.round(value * 100) / 100;
                    this.plugin.settings.animationSpeed = rounded;
                    speedSetting.setDesc(`Scale all icon timers proportionally (${rounded}x).`);
                    await this.plugin.saveSettings();
                    this.plugin.animatedIconService?.syncSettings();
                    this.plugin.generateStylesDebounced();
                })
        );

        if (this.plugin.settings.autoIcons) {
            new obsidian.Setting(autoCard)
                .setName(t("settings.wide_icons.name"))
                .addToggle(toggle => toggle
                    .setValue(this.plugin.settings.wideAutoIcons)
                    .onChange(async (value) => {
                        this.plugin.settings.wideAutoIcons = value;
                        await this.plugin.saveSettings();
                        this.plugin.iconManager?.invalidateCategoryCache();
                        this.plugin.generateStylesDebounced();
                    }));

            new obsidian.Setting(autoCard)
                .setName(t("settings.icon_variety.name"))
                .setDesc('Assigns different icons to items within the same category for better visual distinction.')
                .addToggle(toggle => toggle
                    .setValue(this.plugin.settings.autoIconVariety)
                    .onChange(async (value) => {
                        this.plugin.settings.autoIconVariety = value;
                        this.plugin.iconManager?.invalidateAutoIconCache();
                        this.plugin.animatedIconService?.invalidateCache();
                        await this.plugin.saveSettings();
                        this.refreshTab();
                        await this.plugin.generateStyles();
                    }));

            if (this.plugin.settings.autoIconVariety) {
                new obsidian.Setting(autoCard)
                    .setName(t("settings.shuffle_icons.name"))
                    .setDesc(t("settings.shuffle_icons.desc") || 'Randomize the global seed used for assigning variety icons. If you dislike the current distribution, click this to re-roll them all!')
                    .addButton(button => button
                        .setButtonText(t("settings.shuffle_icons.name"))
                        .onClick(async () => {
                            let newSeed = Math.floor(Math.random() * 1000000) + 1;
                            if (newSeed === this.plugin.settings.varietySeed) {
                                newSeed = (newSeed + 1) % 1000000 + 1;
                            }
                            this.plugin.settings.varietySeed = newSeed;
                            this.plugin.iconManager?.invalidateAutoIconCache();
                            this.plugin.animatedIconService?.invalidateCache();
                            await this.plugin.saveSettings();
                            await this.plugin.generateStyles();
                            new obsidian.Notice('🎲 Variety icons shuffled successfully!');
                        }));
            }

            const currentTagMode: AutoIconsTagMode = this.plugin.settings.autoIconsTagMode ?? 'off';
            new obsidian.Setting(autoCard)
                .setName(t("settings.auto_icons_tag_mode.name"))
                .setDesc(t("settings.auto_icons_tag_mode.desc"))
                .addDropdown(dropdown =>
                    dropdown
                        .addOption("off", t("settings.auto_icons_tag_mode.off"))
                        .addOption("fallback", t("settings.auto_icons_tag_mode.fallback"))
                        .addOption("override", t("settings.auto_icons_tag_mode.override"))
                        .setValue(currentTagMode)
                        .onChange(async (value) => {
                            const nextMode: AutoIconsTagMode =
                                value === "fallback" || value === "override" ? value : "off";
                            this.plugin.settings.autoIconsTagMode = nextMode;
                            this.plugin.iconManager?.invalidateAutoIconCache();
                            this.plugin.animatedIconService?.invalidateCache();
                            await this.plugin.saveSettings();
                            this.refreshTab();
                            await this.plugin.generateStyles();
                        })
                );

            if (currentTagMode !== 'off') {
                const warnEl = autoCard.createDiv({ cls: 'cf-tag-mode-warning' });
                warnEl.setText(t("settings.auto_icons_tag_mode.duplicate_warning"));
                warnEl.setCssStyles({
                    fontSize: "0.82em",
                    color: "var(--text-warning, var(--text-accent))",
                    backgroundColor: "var(--background-secondary-alt)",
                    borderLeft: "3px solid var(--text-warning, var(--interactive-accent))",
                    borderRadius: "6px",
                    padding: "8px 10px",
                    marginTop: "-4px",
                    marginBottom: "10px",
                    lineHeight: "1.4"
                });
            }

            new obsidian.Setting(autoCard)
                .setName(t("settings.default_closed_icon.name"))
                .setDesc('Customize the default icon shown for closed folders when auto-icons are enabled.')
                .addText(text => {
                    text.setValue(this.plugin.settings.defaultClosedFolderIcon || "lucide-folder");
                    text.onChange(async (val) => {
                        this.plugin.settings.defaultClosedFolderIcon = val;
                        await this.plugin.saveSettings();
                        this.plugin.generateStylesDebounced();
                    });
                    const btn = new obsidian.ButtonComponent(text.inputEl.parentElement);
                    btn.setButtonText(t("common.choose")).onClick(() => {
                        new IconPickerModal(this.app, this.plugin, text.getValue(), async (iconId) => {
                            text.setValue(iconId);
                            this.plugin.settings.defaultClosedFolderIcon = iconId;
                            await this.plugin.saveSettings();
                            this.plugin.generateStylesDebounced();
                        }).open();
                    });
                    btn.buttonEl.setCssStyles({ marginLeft: "8px" });
                });

            new obsidian.Setting(autoCard)
                .setName(t("settings.default_open_icon.name"))
                .setDesc('Customize the default icon shown for open folders when auto-icons are enabled.')
                .addText(text => {
                    text.setValue(this.plugin.settings.defaultOpenFolderIcon || "lucide-folder-open");
                    text.onChange(async (val) => {
                        this.plugin.settings.defaultOpenFolderIcon = val;
                        await this.plugin.saveSettings();
                        this.plugin.generateStylesDebounced();
                    });
                    const btn = new obsidian.ButtonComponent(text.inputEl.parentElement);
                    btn.setButtonText(t("common.choose")).onClick(() => {
                        new IconPickerModal(this.app, this.plugin, text.getValue(), async (iconId) => {
                            text.setValue(iconId);
                            this.plugin.settings.defaultOpenFolderIcon = iconId;
                            await this.plugin.saveSettings();
                            this.plugin.generateStylesDebounced();
                        }).open();
                    });
                    btn.buttonEl.setCssStyles({ marginLeft: "8px" });
                });

            // 🎯 Advanced Icon Rules & Targeting Card (Dedicated card for rule autonomy)
            const rulesCard = this.settingTab.makeCard(containerEl, "🎯", t("settings.icon_rules_card.title"));

            const rulesDesc = rulesCard.createDiv();
            rulesDesc.setCssStyles({
                fontSize: "0.85em",
                color: "var(--text-muted)",
                marginBottom: "14px",
                lineHeight: "1.4"
            });
            rulesDesc.setText(t('settings.regex_rules_hint'));

            // Modern, collapsible guide dedicated strictly to regex patterns for Obsidian notes
            const guideDetails = rulesCard.createEl('details', { cls: 'cf-rules-guide' });

            const summary = guideDetails.createEl('summary', { cls: 'cf-rules-guide-summary' });

            const titleWrap = summary.createDiv('cf-rules-guide-title');
            const iconSpan = titleWrap.createSpan();
            obsidian.setIcon(iconSpan, 'code');
            titleWrap.createSpan({ text: t('settings.icon_rule.guide_title') });

            const rightWrap = summary.createDiv();
            rightWrap.setCssStyles({ display: 'flex', alignItems: 'center', gap: '8px' });
            const badge = rightWrap.createSpan({ text: t('settings.icon_rule.guide_subtitle') });
            badge.setCssStyles({
                fontSize: '0.8em',
                padding: '2px 8px',
                borderRadius: '12px',
                background: 'var(--background-secondary)',
                border: '1px solid var(--background-modifier-border)',
                color: 'var(--text-muted)'
            });
            const chevronSpan = rightWrap.createSpan({ cls: 'cf-rules-guide-chevron' });
            obsidian.setIcon(chevronSpan, 'chevron-down');

            const guideBody = guideDetails.createDiv('cf-rules-guide-body');

            // 1. Regex Operations Cheatsheet Bar (Lists all regex operations)
            const cheatBar = guideBody.createDiv('cf-rules-cheat-bar');
            const cheatTitle = cheatBar.createSpan('cf-rules-cheat-title');
            const infoIcon = cheatTitle.createSpan();
            obsidian.setIcon(infoIcon, 'sliders');
            cheatTitle.createSpan({ text: t('settings.icon_rule.cheat_title') });

            const cheats: Array<{ op: string; descKey: TranslationKey }> = [
                { op: '^', descKey: 'settings.icon_rule.cheat_start' },
                { op: '$', descKey: 'settings.icon_rule.cheat_end' },
                { op: '\\d', descKey: 'settings.icon_rule.cheat_digit' },
                { op: 'a|b', descKey: 'settings.icon_rule.cheat_or' },
                { op: '.*', descKey: 'settings.icon_rule.cheat_wildcard' },
                { op: '\\[ \\]', descKey: 'settings.icon_rule.cheat_brackets' },
            ];

            cheats.forEach(c => {
                const chip = cheatBar.createSpan('cf-rules-cheat-chip');
                chip.createEl('code', { cls: 'cf-rules-code-badge', text: c.op });
                chip.createSpan({ text: t(c.descKey) });
            });

            // 2. Obsidian Note & Folder Regex Patterns Table
            const recipesTable = guideBody.createDiv('cf-rules-recipes-table');
            const recipesHeader = recipesTable.createDiv('cf-rules-recipes-header');
            const recIcon = recipesHeader.createSpan();
            obsidian.setIcon(recIcon, 'code');
            recipesHeader.createSpan({ text: t('settings.icon_rule.recipes_title') });

            const recipes: Array<{ code: string; nameKey: TranslationKey; matchKey: TranslationKey }> = [
                { code: '^\\d{4}-\\d{2}-\\d{2}', nameKey: 'settings.icon_rule.recipe_daily', matchKey: 'settings.icon_rule.recipe_daily_match' },
                { code: '^\\d{4}-W\\d{1,2}', nameKey: 'settings.icon_rule.recipe_weekly', matchKey: 'settings.icon_rule.recipe_weekly_match' },
                { code: '^\\d{2}\\s', nameKey: 'settings.icon_rule.recipe_para', matchKey: 'settings.icon_rule.recipe_para_match' },
                { code: '^(meeting|call|sync)', nameKey: 'settings.icon_rule.recipe_meetings', matchKey: 'settings.icon_rule.recipe_meetings_match' },
                { code: '^(book|paper|read)', nameKey: 'settings.icon_rule.recipe_reading', matchKey: 'settings.icon_rule.recipe_reading_match' },
                { code: '^\\[(todo|done|wip)\\]', nameKey: 'settings.icon_rule.recipe_status', matchKey: 'settings.icon_rule.recipe_status_match' },
                { code: '\\((draft|template)\\)$', nameKey: 'settings.icon_rule.recipe_suffix', matchKey: 'settings.icon_rule.recipe_suffix_match' },
                { code: '^(archive|old|backup)', nameKey: 'settings.icon_rule.recipe_archive', matchKey: 'settings.icon_rule.recipe_archive_match' },
            ];

            recipes.forEach(r => {
                const row = recipesTable.createDiv('cf-rules-recipe-row');
                row.createEl('code', { cls: 'cf-rules-code-badge', text: r.code });
                row.createSpan({ cls: 'cf-rules-recipe-name', text: t(r.nameKey) });
                row.createSpan({ cls: 'cf-rules-recipe-matches', text: t(r.matchKey) });
            });

            // 3. Pro tip callout with shield icon
            const proTip = guideBody.createDiv('cf-rules-pro-tip');
            const tipIcon = proTip.createSpan();
            obsidian.setIcon(tipIcon, 'shield-check');
            proTip.createSpan({ text: t('settings.icon_rule.pro_tip') });

            // Advanced Icon Rule Builder
            const rulesUIContainer = rulesCard.createDiv('cf-rules-builder');
            rulesUIContainer.setCssStyles({
                marginTop: '15px', background: 'var(--background-secondary)', padding: '16px',
                borderRadius: '8px', border: '1px solid var(--background-modifier-border)'
            });

            const renderRulesUI = () => {
                rulesUIContainer.empty();

                const header = rulesUIContainer.createDiv();
                header.setCssStyles({ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' });
                header.createEl('h4', { text: t("settings.active_rules") }).setCssStyles({ margin: '0' });

                const addBtn = header.createEl('button', { text: t('settings.add_rule'), cls: 'mod-cta' });

                let rules = (this.plugin.settings.customIconRules || "").split('\n').filter(r => r.trim().length > 0);

                const list = rulesUIContainer.createDiv('cf-rules-list');
                list.setCssStyles({ display: 'flex', flexDirection: 'column', gap: '8px' });

                const saveRules = async () => {
                    this.plugin.settings.customIconRules = rules.join('\n');
                    await this.plugin.saveSettings();
                    this.plugin.iconManager?.invalidateCategoryCache();
                    this.plugin.generateStylesDebounced();
                };

                rules.forEach((rule, index) => {
                    const row = list.createDiv();
                    row.setCssStyles({
                        display: 'grid',
                        gridTemplateColumns: '110px 135px 1fr 36px 55px 24px',
                        gap: '8px',
                        alignItems: 'center',
                        width: '100%'
                    });

                    const parsed = IconRuleSet.parseRule(rule);
                    const pattern = parsed.pattern;
                    let icon = parsed.icon;
                    let target = parsed.target;
                    let mode = parsed.mode;

                    // Scope selector button using native Lucide icons
                    const scopeBtn = row.createEl('button', { cls: 'cf-scope-btn' });
                    scopeBtn.title = t("settings.icon_rule.scope_tooltip");
                    scopeBtn.setCssStyles({
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0 8px',
                        height: '32px',
                        boxSizing: 'border-box',
                        fontSize: '0.85em',
                        borderRadius: '6px',
                        background: 'var(--background-secondary-alt)',
                        color: 'var(--text-normal)',
                        border: '1px solid var(--background-modifier-border)',
                        cursor: 'pointer',
                        width: '100%',
                        minWidth: '0'
                    });

                    const updateScopeVisuals = () => {
                        scopeBtn.empty();
                        const leftWrap = scopeBtn.createSpan();
                        leftWrap.setCssStyles({ display: 'inline-flex', alignItems: 'center', gap: '6px', overflow: 'hidden', whiteSpace: 'nowrap' });

                        const iconSpan = leftWrap.createSpan();
                        iconSpan.setCssStyles({ display: 'inline-flex', alignItems: 'center', flexShrink: '0' });
                        const lucideName = target === 'folders' ? 'folder' : (target === 'files' ? 'file-text' : 'layers');
                        obsidian.setIcon(iconSpan, lucideName);
                        const svgEl = iconSpan.querySelector('svg');
                        if (svgEl) {
                            (svgEl as unknown as HTMLElement).setCssStyles({ width: '14px', height: '14px', color: 'var(--text-accent)' });
                        }

                        const labelText = target === 'folders'
                            ? t("settings.icon_rule.target.folders")
                            : (target === 'files' ? t("settings.icon_rule.target.files") : t("settings.icon_rule.target.all"));
                        const labelSpan = leftWrap.createSpan({ text: labelText });
                        labelSpan.setCssStyles({ overflow: 'hidden', textOverflow: 'ellipsis' });

                        const chev = scopeBtn.createSpan();
                        chev.setCssStyles({ display: 'inline-flex', alignItems: 'center', opacity: '0.6', flexShrink: '0' });
                        obsidian.setIcon(chev, 'chevron-down');
                        const chevSvg = chev.querySelector('svg');
                        if (chevSvg) {
                            (chevSvg as unknown as HTMLElement).setCssStyles({ width: '12px', height: '12px' });
                        }
                    };
                    updateScopeVisuals();

                    scopeBtn.onclick = (e: MouseEvent) => {
                        e.preventDefault();
                        const menu = new obsidian.Menu();
                        menu.addItem(item => {
                            item.setTitle(t("settings.icon_rule.target.all"))
                                .setIcon("layers")
                                .setChecked(target === 'all')
                                .onClick(() => {
                                    target = 'all';
                                    updateScopeVisuals();
                                    updateRule();
                                });
                        });
                        menu.addItem(item => {
                            item.setTitle(t("settings.icon_rule.target.folders"))
                                .setIcon("folder")
                                .setChecked(target === 'folders')
                                .onClick(() => {
                                    target = 'folders';
                                    updateScopeVisuals();
                                    updateRule();
                                });
                        });
                        menu.addItem(item => {
                            item.setTitle(t("settings.icon_rule.target.files"))
                                .setIcon("file-text")
                                .setChecked(target === 'files')
                                .onClick(() => {
                                    target = 'files';
                                    updateScopeVisuals();
                                    updateRule();
                                });
                        });
                        menu.showAtMouseEvent(e);
                    };

                    // Matching Mode selector button using native Lucide icons
                    const modeBtn = row.createEl('button', { cls: 'cf-mode-btn' });
                    modeBtn.title = t("settings.icon_rule.mode_tooltip");
                    modeBtn.setCssStyles({
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0 8px',
                        height: '32px',
                        boxSizing: 'border-box',
                        fontSize: '0.85em',
                        borderRadius: '6px',
                        background: 'var(--background-secondary-alt)',
                        color: 'var(--text-normal)',
                        border: '1px solid var(--background-modifier-border)',
                        cursor: 'pointer',
                        width: '100%',
                        minWidth: '0'
                    });

                    const updateModeVisuals = () => {
                        modeBtn.empty();
                        const leftWrap = modeBtn.createSpan();
                        leftWrap.setCssStyles({ display: 'inline-flex', alignItems: 'center', gap: '6px', overflow: 'hidden', whiteSpace: 'nowrap' });

                        const iconSpan = leftWrap.createSpan();
                        iconSpan.setCssStyles({ display: 'inline-flex', alignItems: 'center', flexShrink: '0' });
                        let lucideName = 'search';
                        let labelText = t("settings.icon_rule.mode.contains");

                        if (mode === 'exact') {
                            lucideName = 'equal';
                            labelText = t("settings.icon_rule.mode.exact");
                        } else if (mode === 'starts_with') {
                            lucideName = 'align-left';
                            labelText = t("settings.icon_rule.mode.starts_with");
                        } else if (mode === 'ends_with') {
                            lucideName = 'align-right';
                            labelText = t("settings.icon_rule.mode.ends_with");
                        } else if (mode === 'regex') {
                            lucideName = 'code';
                            labelText = t("settings.icon_rule.mode.regex");
                        }

                        obsidian.setIcon(iconSpan, lucideName);
                        const svgEl = iconSpan.querySelector('svg');
                        if (svgEl) {
                            (svgEl as unknown as HTMLElement).setCssStyles({ width: '14px', height: '14px', color: 'var(--text-accent)' });
                        }

                        const labelSpan = leftWrap.createSpan({ text: labelText });
                        labelSpan.setCssStyles({ overflow: 'hidden', textOverflow: 'ellipsis' });

                        const chev = modeBtn.createSpan();
                        chev.setCssStyles({ display: 'inline-flex', alignItems: 'center', opacity: '0.6', flexShrink: '0' });
                        obsidian.setIcon(chev, 'chevron-down');
                        const chevSvg = chev.querySelector('svg');
                        if (chevSvg) {
                            (chevSvg as unknown as HTMLElement).setCssStyles({ width: '12px', height: '12px' });
                        }
                    };
                    updateModeVisuals();

                    modeBtn.onclick = (e: MouseEvent) => {
                        e.preventDefault();
                        const menu = new obsidian.Menu();
                        menu.addItem(item => {
                            item.setTitle(t("settings.icon_rule.mode.contains"))
                                .setIcon("search")
                                .setChecked(mode === 'contains')
                                .onClick(() => {
                                    mode = 'contains';
                                    updateModeVisuals();
                                    updateRule();
                                });
                        });
                        menu.addItem(item => {
                            item.setTitle(t("settings.icon_rule.mode.exact"))
                                .setIcon("equal")
                                .setChecked(mode === 'exact')
                                .onClick(() => {
                                    mode = 'exact';
                                    updateModeVisuals();
                                    updateRule();
                                });
                        });
                        menu.addItem(item => {
                            item.setTitle(t("settings.icon_rule.mode.starts_with"))
                                .setIcon("align-left")
                                .setChecked(mode === 'starts_with')
                                .onClick(() => {
                                    mode = 'starts_with';
                                    updateModeVisuals();
                                    updateRule();
                                });
                        });
                        menu.addItem(item => {
                            item.setTitle(t("settings.icon_rule.mode.ends_with"))
                                .setIcon("align-right")
                                .setChecked(mode === 'ends_with')
                                .onClick(() => {
                                    mode = 'ends_with';
                                    updateModeVisuals();
                                    updateRule();
                                });
                        });
                        menu.addItem(item => {
                            item.setTitle(t("settings.icon_rule.mode.regex"))
                                .setIcon("code")
                                .setChecked(mode === 'regex')
                                .onClick(() => {
                                    mode = 'regex';
                                    updateModeVisuals();
                                    updateRule();
                                });
                        });
                        menu.showAtMouseEvent(e);
                    };

                    const patInp = row.createEl('input', { type: 'text', placeholder: t("common.regex_name_placeholder") });
                    patInp.value = pattern;
                    patInp.setCssStyles({
                        width: '100%',
                        minWidth: '0',
                        height: '32px',
                        boxSizing: 'border-box',
                        fontFamily: 'var(--font-monospace)'
                    });

                    const iconBtn = row.createEl('button');
                    iconBtn.title = "Choose icon";
                    iconBtn.setCssStyles({
                        width: '100%',
                        height: '32px',
                        padding: '0',
                        boxSizing: 'border-box',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        overflow: 'hidden'
                    });

                    const setIconBtnVisuals = (currentIcon: string) => {
                        iconBtn.empty();
                        if (this.plugin.iconManager.isEmojiIcon(currentIcon)) {
                            iconBtn.setText(currentIcon || "Choose icon");
                        } else if (currentIcon) {
                            const cleanId = currentIcon.replace(/^lucide-/, '');
                            const svg = this.plugin.iconManager.getIconSvg(currentIcon, false) ||
                                        this.plugin.iconManager.getIconSvg(cleanId, false) ||
                                        this.plugin.iconManager.getIconSvg(`lucide-${cleanId}`, false);
                            if (svg) {
                                // eslint-disable-next-line no-unsanitized/method -- Contextual fragment is safe here as svg content comes from curated internal asset maps or local files
                                const frag = activeDocument.createRange().createContextualFragment(svg);
                                const svgEl = frag.querySelector('svg');
                                if (svgEl) {
                                    const isMeteo = currentIcon.startsWith('meteocons-') || currentIcon.startsWith('meteocons:') || currentIcon.startsWith('meteocons_');
                                    const isUseAnimations = currentIcon.startsWith('useanimations-') || currentIcon.startsWith('useanimations:') || currentIcon.startsWith('useanimations_') || currentIcon.startsWith('ua-');
                                    (svgEl as unknown as HTMLElement).setCssStyles({
                                        width: '16px', height: '16px',
                                        color: 'currentColor',
                                        ...(isMeteo ? { transform: "scale(1.45)", transformOrigin: "center center" } : (isUseAnimations ? { transform: "scale(1.15)", transformOrigin: "center center" } : {}))
                                    });
                                    iconBtn.appendChild(svgEl);
                                    return;
                                }
                            }
                            const iconSpan = iconBtn.createSpan();
                            obsidian.setIcon(iconSpan, cleanId);
                            if (iconSpan.childElementCount > 0) {
                                const svgEl = iconSpan.querySelector('svg');
                                if (svgEl) {
                                    (svgEl as unknown as HTMLElement).setCssStyles({ width: '16px', height: '16px', color: 'currentColor' });
                                }
                                return;
                            }
                            iconBtn.setText(currentIcon);
                        } else {
                            iconBtn.setText("Choose icon");
                        }
                    };
                    setIconBtnVisuals(icon);

                    const prioInp = row.createEl('input', { type: 'number', placeholder: '1-100' });
                    prioInp.min = "1";
                    prioInp.max = "100";
                    prioInp.title = t("common.priority_placeholder");
                    prioInp.value = parsed.priority;
                    prioInp.setCssStyles({
                        width: '100%',
                        height: '32px',
                        boxSizing: 'border-box',
                        textAlign: 'center'
                    });

                    const updateRule = () => {
                        const formatted = IconRuleSet.formatRule(patInp.value, icon, prioInp.value, target, mode);
                        if (formatted) {
                            rules[index] = formatted;
                            void saveRules();
                        }
                    };

                    patInp.onchange = updateRule;
                    prioInp.onchange = updateRule;

                    iconBtn.onclick = () => {
                        new IconPickerModal(this.app, this.plugin, icon, (selectedIcon) => {
                            icon = selectedIcon;
                            setIconBtnVisuals(icon);
                            updateRule();
                        }).open();
                    };

                    const delBtn = row.createEl('button', { text: '×' });
                    delBtn.title = "Delete rule";
                    delBtn.setCssStyles({
                        width: '100%',
                        height: '32px',
                        padding: '0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-error)',
                        cursor: 'pointer',
                        border: 'none',
                        background: 'transparent',
                        fontSize: '1.2em'
                    });
                    delBtn.onclick = () => {
                        rules.splice(index, 1);
                        void saveRules().then(() => renderRulesUI());
                    };
                });

                if (rules.length === 0) {
                    list.createDiv({ text: t("settings.no_custom_rules") }).setCssStyles({ color: 'var(--text-muted)', fontStyle: 'italic', padding: '8px 0' });
                }

                addBtn.onclick = () => {
                    rules.push("New_Rule = lucide-sparkles @100 ::all ::contains");
                    void saveRules().then(() => renderRulesUI());
                };
            };

            renderRulesUI();
        }

        // 📦 Custom Icon Management Card
        const customIconCard = this.settingTab.makeCard(containerEl, "📦", "Custom icon management");

        const iconDesc = customIconCard.createEl("p", { text: t("settings.icon_management.desc") });
        iconDesc.setCssStyles({ fontSize: "0.85em", color: "var(--text-muted)", marginBottom: "20px", lineHeight: "1.4" });

        const tip = customIconCard.createDiv({ text: t("settings.pro_tip_custom_ids") });
        tip.setCssStyles({ fontSize: "0.8em", color: "var(--text-accent)", marginBottom: "15px", fontStyle: "italic" });

        const manualWrap = customIconCard.createDiv();
        manualWrap.setCssStyles({
            padding: "16px", background: "var(--background-secondary-alt)", borderRadius: "10px",
            border: "1px solid var(--background-modifier-border)", marginBottom: "20px"
        });

        const manualTitle = manualWrap.createDiv({ text: t("settings.add_single_icon") });
        manualTitle.setCssStyles({ fontWeight: "700", marginBottom: "10px", fontSize: "0.9em" });
        const manualRow = manualWrap.createDiv();
        manualRow.setCssStyles({ display: "flex", gap: "8px", flexWrap: "wrap" });
        const idInp = manualRow.createEl("input", { placeholder: "Icon ID (e.g. cloud-logo)" });
        const svgInp = manualRow.createEl("input", { placeholder: "SVG code (<svg...)" });
        idInp.setCssStyles({ flex: "1" }); svgInp.setCssStyles({ flex: "3" });

        const addBtn = manualRow.createEl("button", { text: t("settings.add_icon"), cls: "mod-cta" });
        addBtn.onclick = async () => {
            const id = idInp.value.trim();
            const svg = svgInp.value.trim();
            if (!id || !svg.startsWith("<svg")) {
                new obsidian.Notice(t("notice.valid_id_svg_required"));
                return;
            }
            this.plugin.addCustomIcon(id, svg);
            await this.plugin.saveLocalCustomIcons();
            this.plugin.registerCustomIcons();
            await this.plugin.saveSettings();

            this.refreshTab();
            new obsidian.Notice(t("notice.icon_registered", { id }));
        };

        new obsidian.Setting(customIconCard)
            .setName(t("settings.bulk_import_url"))
            .setDesc("Enter a URL to a JSON icon pack { 'id': '<svg...>' }")
            .addText(text => {
                text.setPlaceholder(t("settings.import_url_placeholder"));
                const impBtn = customIconCard.createEl("button", { text: t("settings.import_btn") });
                impBtn.setCssStyles({ marginLeft: "8px" });
                impBtn.onclick = async () => {
                    const url = text.getValue().trim();
                    if (!url) return;
                    await this.settingTab.importUrl(url);
                };
            });

        new obsidian.Setting(customIconCard)
            .setName("Auto-detect existing icon packs")
            .setDesc("Scan local vault storage and JSON assets to self-check and detect installed icon packs, repairing any missing icon registrations.")
            .addButton(btn => btn
                .setButtonText("Self-check & detect packs")
                .setCta()
                .onClick(async () => {
                    btn.setButtonText("Scanning...");
                    btn.disabled = true;
                    try {
                        await this.plugin.loadLocalCustomIcons();
                        await this.plugin.loadLocalIcons();
                        this.plugin.registerCustomIcons();
                        await this.plugin.saveSettings();
                        this.plugin.iconManager?.invalidateCategoryCache();
                        this.plugin.generateStylesDebounced();

                        const customMap = this.plugin.getCustomIconsMap();
                        const localFsMap = this.plugin.localFileSystemIcons || {};
                        const totalCount = new Set([...Object.keys(customMap), ...Object.keys(localFsMap)]).size;

                        new obsidian.Notice(`Auto-detection complete: Found ${totalCount} custom icons across local vault packs.`);
                    } catch (err) {
                        new obsidian.Notice(`Auto-detection error: ${(err as Error)?.message || String(err)}`);
                    } finally {
                        btn.disabled = false;
                        btn.setButtonText("Self-check & detect packs");
                        this.refreshTab();
                    }
                }));

        // ⭐ Featured Icon Packs Card
        const featCard = this.settingTab.makeCard(containerEl, "⭐", "Featured icon packs");
        featCard.createDiv("cf-grid");

        const featuredCounts = computeInstalledPackCounts();

        FEATURED_ICON_PACKS.forEach(p => {
            const installedCount = featuredCounts.get(p.prefix) || featuredCounts.get(p.packId) || 0;
            const isInstalled = installedCount > 0;

            const row = featCard.createDiv("setting-item");
            Object.assign(row.style, {
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "16px", gap: "20px"
            });

            const content = row.createDiv();
            content.setCssStyles({ flex: "1" });

            const titleRow = content.createDiv();
            titleRow.setCssStyles({ display: "flex", alignItems: "center", gap: "10px" });

            const pName = titleRow.createDiv({ text: p.name });
            pName.setCssStyles({ fontWeight: "600" });

            const badge = titleRow.createDiv({
                text: isInstalled ? `✓ Installed (${installedCount} icons)` : "Not installed"
            });
            badge.setCssStyles({
                fontSize: "0.75em",
                fontWeight: "600",
                padding: "2px 8px",
                borderRadius: "999px",
                backgroundColor: isInstalled ? "rgba(16, 185, 129, 0.15)" : "var(--background-secondary-alt)",
                color: isInstalled ? "#10b981" : "var(--text-muted)",
                border: isInstalled ? "1px solid rgba(16, 185, 129, 0.3)" : "1px solid var(--background-modifier-border)"
            });

            const pDesc = content.createDiv({ text: p.desc });
            pDesc.setCssStyles({ fontSize: "0.8em", marginTop: "4px" });

            const link = content.createEl("a", { text: t("settings.view_source"), href: p.url });
            link.setCssStyles({
                fontSize: "0.7em", color: "var(--text-accent)", marginTop: "4px", display: "inline-block"
            });

            const btnGroup = row.createDiv();
            btnGroup.setCssStyles({ display: "flex", gap: "8px" });

            const downloadBtn = btnGroup.createEl("button", { text: isInstalled ? t("settings.redownload_pack") : t("settings.download_pack") });
            downloadBtn.setCssStyles({ minWidth: "90px" });
            downloadBtn.onclick = async () => {
                downloadBtn.setText(t("settings.downloading_pack"));
                downloadBtn.disabled = true;
                try {
                    const count = await this.plugin.autoDownloadPack(p.url, p.prefix);
                    new obsidian.Notice(t("settings.download_success", { count, name: p.name }));
                } catch (err) {
                    const msg = (err as Error)?.message || String(err);
                    new obsidian.Notice(t("settings.download_failed", { name: p.name, msg }), 6000);
                } finally {
                    downloadBtn.disabled = false;
                    this.refreshTab();
                }
            };

            if (isInstalled) {
                const removeBtn = btnGroup.createEl("button", { text: t("settings.remove_pack") });
                removeBtn.setCssStyles({ minWidth: "80px", color: "var(--text-error)" });
                removeBtn.onclick = async () => {
                    const count = await this.plugin.removePackIcons(p.prefix);
                    new obsidian.Notice(`Removed ${count} icons from ${p.name}.`);

                    this.refreshTab();
                };
            }
        });

        // 📚 Custom Icon Library Card
        const libCard = this.settingTab.makeCard(containerEl, "📚", "Custom icon library");
        const customIconList = Object.entries(this.plugin.getCustomIconsMap());

        if (customIconList.length === 0) {
            const emptyMsg = libCard.createDiv({ text: t("settings.no_custom_icons") });
            emptyMsg.setCssStyles({ color: "var(--text-muted)", fontStyle: "italic", padding: "10px" });
        } else {
            const packMap = new Map<string, Array<[string, string]>>();
            packMap.set("all", customIconList);

            for (const [id, svg] of customIconList) {
                const prefixMatch = id.match(/^([a-z0-9-_]+?)-/i);
                const packKey = prefixMatch ? prefixMatch[1].toLowerCase() : "custom";
                if (!packMap.has(packKey)) {
                    packMap.set(packKey, []);
                }
                const list = packMap.get(packKey);
                if (list) list.push([id, svg]);
            }

            const ctrlBar = libCard.createDiv();
            ctrlBar.setCssStyles({
                display: "flex",
                gap: "12px",
                alignItems: "center",
                marginBottom: "12px",
                flexWrap: "wrap"
            });

            const packSelect = ctrlBar.createEl("select");
            packSelect.setCssStyles({
                padding: "6px 12px",
                borderRadius: "6px",
                backgroundColor: "var(--background-modifier-form-field)",
                color: "var(--text-normal)",
                border: "1px solid var(--background-modifier-border)",
                cursor: "pointer"
            });

            const packLabels: Record<string, string> = {
                "all": "All Icon Packs",
                "line-md": "Line Icons (Animated)",
                "simple-icons": "Simple Icons",
                "feather": "Feather Icons",
                "tabler": "Tabler Icons",
                "bi": "Bootstrap Icons",
                "ri": "Remix Icons",
                "fa-solid": "Font Awesome Solid",
                "fa-regular": "Font Awesome Regular",
                "bx": "Boxicons",
                "octicon": "Octicons",
                "ra": "RPG Awesome",
                "cf": "Community Pack",
                "custom": "Custom Icons"
            };

            for (const [pKey, items] of packMap.entries()) {
                const name = packLabels[pKey] || pKey.toUpperCase();
                const opt = packSelect.createEl("option", { value: pKey, text: `${name} (${items.length})` });
                if (pKey === "all") opt.text = `All Icon Packs (${items.length})`;
            }

            const searchInput = ctrlBar.createEl("input", {
                type: "text",
                placeholder: t("settings.filter_icon_name")
            });
            searchInput.setCssStyles({
                padding: "6px 12px",
                borderRadius: "6px",
                backgroundColor: "var(--background-modifier-form-field)",
                color: "var(--text-normal)",
                border: "1px solid var(--background-modifier-border)",
                flex: "1",
                minWidth: "160px"
            });

            const lib = libCard.createDiv("cf-icon-grid");
            const lowerNames = new Map(customIconList.map(([id]) => [id, id.toLowerCase()]));
            const svgTemplateCache = new LRUCache<string, Element>(256);

            const getSvgTemplate = (id: string, svg: string): Element | null => {
                const cached = svgTemplateCache.get(id);
                if (cached) return cached;

                const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
                const svgEl = doc.querySelector('svg');
                if (!svgEl) return null;
                svgEl.setCssStyles({ width: "24px", height: "24px" });
                svgTemplateCache.set(id, svgEl);
                return svgEl;
            };

            const virtualGrid = new VirtualizedIconGrid<[string, string]>({
                container: lib,
                itemSize: 44,
                gap: 12,
                renderItem: ([id, svg], item) => {
                    item.addClass("cf-icon-item");
                    item.setAttribute("aria-label", id);

                    const templateSvg = getSvgTemplate(id, svg);
                    if (templateSvg) {
                        item.appendChild(this.settingTab.containerEl.ownerDocument.importNode(templateSvg, true));
                    }

                    const del = item.createEl("button", { text: "×", cls: "cf-btn-remove" });
                    del.onclick = async (e) => {
                        e.stopPropagation();
                        this.plugin.removeCustomIcon(id);
                        await this.plugin.saveLocalCustomIcons();
                        await this.plugin.saveSettings();
                        this.refreshTab();
                    };
                }
            });
            this.virtualGrid = virtualGrid;

            let currentPackKey = "all";
            let currentSearch = "";

            const renderGrid = () => {
                const packItems = packMap.get(currentPackKey) || customIconList;
                const filtered = currentSearch
                    ? packItems.filter(([id]) => lowerNames.get(id)?.includes(currentSearch))
                    : packItems;
                virtualGrid.setItems(filtered, t("settings.no_matching_icons"));
            };

            packSelect.onchange = () => {
                currentPackKey = packSelect.value;
                renderGrid();
            };

            searchInput.oninput = () => {
                currentSearch = searchInput.value.toLowerCase().trim();
                if (this.searchTimeout !== null) window.clearTimeout(this.searchTimeout);
                this.searchTimeout = window.setTimeout(() => {
                    this.searchTimeout = null;
                    renderGrid();
                }, 150);
            };

            renderGrid();
        }

        // 📥 Manual Icon Pack Import Card
        const manImportCard = this.settingTab.makeCard(containerEl, "📥", "Manual icon pack import");
        const packDesc = manImportCard.createEl('p', { text: t('settings.manual_import_desc') });
        packDesc.setCssStyles({ fontSize: "0.85em", color: "var(--text-muted)" });

        let manualJson = "";
        new obsidian.Setting(manImportCard)
            .setName(t("settings.icon_pack_json"))
            .addTextArea(text => {
                text.setPlaceholder(t("settings.icon_pack_json_placeholder"))
                    .onChange(value => { manualJson = value; });
                text.inputEl.setCssStyles({
                    width: "100%", height: "150px", fontFamily: "var(--font-monospace)",
                    background: "var(--background-secondary)"
                });
            });

        new obsidian.Setting(manImportCard)
            .addButton(btn => btn
                .setButtonText(t("settings.import_manual_json_btn"))
                .setCta()
                .onClick(async () => {
                    if (!manualJson.trim()) return;
                    try {
                        const data = JSON.parse(manualJson) as Record<string, unknown>;
                        await this.settingTab.processIconData(data);
                        new obsidian.Notice(t("notice.manual_import_success"));

                        this.refreshTab();
                    } catch (e) {
                        new obsidian.Notice(t("notice.invalid_json_format"));
                        console.error("Colorful Folders: Manual Import failed", (e as Error)?.message || String(e));
                    }
                }));
    }
}
