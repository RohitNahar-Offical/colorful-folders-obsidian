// The published obsidian package only contains type definitions.
export class TFile {}
export class TFolder {}
export class Notice {
    setMessage() {}
    hide() {}
}
export const getIcon = () => null;
export const getIconIds = () => [];
export const getLanguage = () => 'en';
export const requestUrl = () => { throw new Error('Unexpected HTTP request'); };
globalThis.window = { setTimeout() {} };
