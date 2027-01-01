import { TFile, TFolder } from 'obsidian';
import type { IColorfulFoldersPlugin } from '../src/common/types';
import { AIIconClassifier } from '../src/integrations/AIIconClassifier';
import { normalizePathKey, extractCoreIconKeyword } from '../src/common/utils';

describe('AIIconClassifier & Smart Resolution Utilities', () => {
    describe('normalizePathKey', () => {
        it('should normalize paths consistently regardless of slashes or casing', () => {
            expect(normalizePathKey('Folder/Subfolder/File.md')).toBe('folder/subfolder/file');
            expect(normalizePathKey('\\Folder\\Subfolder\\File.md')).toBe('/folder/subfolder/file');
        });
    });

    describe('extractCoreIconKeyword', () => {
        it('should strip common icon pack prefixes (lucide, tabler, simple-icons, ri, fa)', () => {
            expect(extractCoreIconKeyword('lucide-calendar')).toEqual({
                noPrefix: 'calendar',
                core: 'calendar'
            });
            expect(extractCoreIconKeyword('simple-icons-python')).toEqual({
                noPrefix: 'python',
                core: 'python'
            });
            expect(extractCoreIconKeyword('ri-server-line')).toEqual({
                noPrefix: 'server-line',
                core: 'server'
            });
        });

        it('should handle icon style suffixes (line, fill, outline, bold)', () => {
            expect(extractCoreIconKeyword('tb-folder-fill')).toEqual({
                noPrefix: 'folder-fill',
                core: 'folder'
            });
        });
    });

    describe('JSON Repair & Candidate Extractions', () => {
        const repairAndParseJSON = (rawText: string): Record<string, unknown> => {
            if (!rawText) return {};
            let cleanText = rawText.trim();
            cleanText = cleanText.replace(/```json\s*/gi, '').replace(/```\s*$/gi, '').trim();

            try {
                return JSON.parse(cleanText);
            } catch {
                // Fallthrough to repair
            }

            const repairedStr = cleanText
                .replace(/,\s*([}\]])/g, '$1')
                .replace(/(['"])?([a-zA-Z0-9_\-/\.\s]+)\1\s*:\s*/g, '"$2":')
                .replace(/:\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g, ':"$1"');

            try {
                return JSON.parse(repairedStr);
            } catch {
                return {};
            }
        };

        it('should correctly parse clean JSON markdown codeblocks', () => {
            const input = '```json\n{\n  "Work/Meeting.md": ["calendar", "clock", "file-text"]\n}\n```';
            const result = repairAndParseJSON(input);
            expect(result).toEqual({
                "Work/Meeting.md": ["calendar", "clock", "file-text"]
            });
        });

        it('should repair trailing commas in LLM JSON output', () => {
            const input = '{\n  "Work/Meeting.md": ["calendar", "clock", "file-text"],\n}';
            const result = repairAndParseJSON(input);
            expect(result).toEqual({
                "Work/Meeting.md": ["calendar", "clock", "file-text"]
            });
        });
    });
});

describe('Explicit AI icon suggestions', () => {
    const file = Object.assign(new TFile(), { path: 'Work/Plan.md', basename: 'Plan' });
    const folder = Object.assign(new TFolder(), { path: 'Work', name: 'Work', children: [], isRoot: () => false });

    function fixture(target: TFile | TFolder, answer: string, context = true) {
        const calls: unknown[] = [];
        const writes: string[] = [];
        const plugin = {
            settings: {
                aiProvider: 'custom', aiModelName: 'test', aiIncludeFiles: false,
                aiIncludeContentContext: context, customFolderColors: { [target.path]: '#abcdef' }
            },
            app: {
                vault: { cachedRead: async () => 'Review', getAbstractFileByPath: () => target },
                metadataCache: { getFileCache: () => ({ frontmatter: { tags: ['Work'] } }) }
            },
            getCustomIconsMap: () => ({}),
            iconManager: {
                isEmojiIcon: () => false, getIconSvg: (id: string) => id === 'calendar',
                findIconInPacks: () => null, searchFuzzy: () => null
            },
            syncCustomFolderColorsMap: () => writes.push('sync'),
            saveSettings: async () => writes.push('save'),
            generateStyles: async () => writes.push('styles')
        };
        const classifier = new AIIconClassifier(plugin as unknown as IColorfulFoldersPlugin);
        Object.assign(classifier, {
            queryAI: async (payload: unknown) => {
                calls.push(payload);
                return { [target.path]: [answer] };
            }
        });
        return { classifier, calls, writes, styles: plugin.settings.customFolderColors };
    }

    it('sends one deep file request outside the bulk scope and preserves color', async () => {
        const { classifier, calls, writes, styles } = fixture(file, 'calendar');
        const pending = classifier.suggestIcon(file);
        expect(classifier.busy).toBe(true);
        await Promise.all([pending, classifier.suggestIcon(file)]);
        expect(calls).toEqual([[{
            item_path: file.path, semantic_name: 'Plan', type: 'File', snippet: 'Review', tags: 'work'
        }]]);
        expect(styles[file.path]).toEqual({
            hex: '#abcdef', iconId: 'calendar', aiHash: 'Work/Plan.md:Review:work', iconSource: 'ai-custom:test'
        });
        expect(writes).toEqual(['sync', 'save', 'styles']);
        expect(classifier.busy).toBe(false);
    });

    it('uses the folder path hash', async () => {
        const { classifier, calls, styles } = fixture(folder, 'calendar');
        await classifier.suggestIcon(folder);
        expect(calls).toEqual([[{ item_path: 'Work', semantic_name: 'Work', type: 'Folder' }]]);
        expect(styles.Work).toMatchObject({ aiHash: 'Work::' });
    });

    it('omits context in fast mode and rejects unresolved output without writing', async () => {
        const { classifier, calls, writes, styles } = fixture(file, 'zzzz', false);
        await classifier.suggestIcon(file);
        expect(calls).toEqual([[{ item_path: file.path, semantic_name: 'Plan', type: 'File' }]]);
        expect(writes).toEqual([]);
        expect(styles[file.path]).toBe('#abcdef');
        expect(classifier.busy).toBe(false);
    });
});
