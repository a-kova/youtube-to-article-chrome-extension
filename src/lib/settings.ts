import type { Preset, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  language: 'auto',
  defaultPreset: 'blog',
  priceOverride: null,
};

const KEY = 'settings';

export async function getSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get(KEY);
  return { ...DEFAULT_SETTINGS, ...(got[KEY] as Partial<Settings> | undefined) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && changes[KEY]) cb({ ...DEFAULT_SETTINGS, ...(changes[KEY].newValue as Partial<Settings>) });
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

/** Resolve the output language to a human name for the prompt (e.g. "German"). */
export function resolveLanguageName(setting: string, uiLang: string = chrome.i18n.getUILanguage()): string {
  const code = setting === 'auto' ? uiLang : setting;
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Resolve a setting ('auto' or a code) to a primary language code, e.g. 'en-US' -> 'en'. */
export function resolveLanguageCode(setting: string, uiLang: string = chrome.i18n.getUILanguage()): string {
  return (setting === 'auto' ? uiLang : setting).split('-')[0].toLowerCase();
}

export const LANGUAGE_OPTIONS: { code: string; label: string }[] = [
  { code: 'auto', label: 'Browser language' },
  ...['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'uk', 'ru', 'tr', 'ar', 'hi', 'ja', 'ko', 'zh'].map((code) => ({
    code,
    label: new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code,
  })),
];

export type { Preset };
