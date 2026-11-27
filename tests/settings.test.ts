import { describe, expect, it } from 'vitest';
import { resolveLanguageCode, resolveLanguageName } from '../src/lib/settings';

describe('language resolution', () => {
  it('auto falls back to the browser UI language, primary subtag only', () => {
    expect(resolveLanguageCode('auto', 'en-US')).toBe('en');
    expect(resolveLanguageCode('auto', 'uk')).toBe('uk');
  });
  it('an explicit code wins over the UI language', () => {
    expect(resolveLanguageCode('de', 'en-US')).toBe('de');
  });
  it('names a code for the prompt', () => {
    expect(resolveLanguageName('de', 'en')).toBe('German');
  });
});
