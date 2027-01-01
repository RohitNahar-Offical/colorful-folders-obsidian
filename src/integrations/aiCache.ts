import type { ColorfulFoldersSettings, FolderStyle } from '../common/types';

type Input = { path: string; contentSnippet?: string; tags?: string[] };
type Options = Pick<ColorfulFoldersSettings, 'aiProvider' | 'aiModelName' | 'aiSkipUnchanged'>;

export function aiHash(item: Input): string {
    return `${item.path}:${item.contentSnippet || ''}:${(item.tags || []).join(',')}`;
}

export function aiSource(settings: Options): string {
    return settings.aiProvider === 'ollama'
        ? `ai-ollama:${settings.aiModelName || 'qwen2.5:1.5b'}`
        : `ai-custom:${settings.aiModelName || 'local-model'}`;
}

export function canReuseIcon(item: Input, style: FolderStyle | string | undefined, settings: Options, force = false): boolean {
    return !force && settings.aiSkipUnchanged !== false && typeof style === 'object' &&
        !!style?.iconId && style.iconSource === aiSource(settings) && style.aiHash === aiHash(item);
}
