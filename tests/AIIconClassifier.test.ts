import { normalizePathKey, extractCoreIconKeyword } from '../src/common/utils';
import { aiHash, canReuseIcon } from '../src/integrations/aiCache';

describe('AI icon reuse', () => {
    const file = { path: 'Work/A.md', contentSnippet: 'Plan', tags: ['a', 'b'] };
    const settings = { aiProvider: 'custom' as const, aiModelName: 'test' };
    const style = { iconId: 'calendar', iconSource: 'ai-custom:test', aiHash: 'Work/A.md:Plan:a,b' };

    it('matches the persisted format for folders and files', () => {
        expect(aiHash({ path: 'Work' })).toBe('Work::');
        expect(aiHash(file)).toBe(style.aiHash);
        expect(canReuseIcon(file, style, settings)).toBe(true);
    });

    it('invalidates changed input, provider or model', () => {
        for (const change of [{ path: 'B.md' }, { contentSnippet: 'New' }, { tags: [] }]) {
            expect(canReuseIcon({ ...file, ...change }, style, settings)).toBe(false);
        }
        expect(canReuseIcon(file, style, { ...settings, aiProvider: 'ollama' })).toBe(false);
        expect(canReuseIcon(file, style, { ...settings, aiModelName: 'new' })).toBe(false);
    });

    it('requires a saved AI icon and respects both bypasses', () => {
        expect(canReuseIcon(file, { ...style, iconId: '' }, settings)).toBe(false);
        expect(canReuseIcon(file, { ...style, iconSource: 'embedding' }, settings)).toBe(false);
        expect(canReuseIcon(file, style, settings, true)).toBe(false);
        expect(canReuseIcon(file, style, { ...settings, aiSkipUnchanged: false })).toBe(false);
    });
});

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
