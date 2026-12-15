// languages.test.ts - Device locale matching (src/i18n/languages.ts): the phone's ordered
// locale list picks the first language we ship, regions and scripts map to our language,
// old codes are understood, and English is the fallback.
import { ALL_LANGUAGES, matchLocales, RTL_CODES, type DeviceLocale } from '../src/i18n/languages';

const tags = (...list: string[]): DeviceLocale[] => list.map((languageTag) => ({ languageTag }));
const match = (...list: string[]) => matchLocales(tags(...list), ALL_LANGUAGES, 'en');

describe('matchLocales', () => {
  it('maps regional variants to the shipped language', () => {
    expect(match('pt-BR')).toBe('pt');
    expect(match('pt-PT')).toBe('pt');
    expect(match('es-MX')).toBe('es');
    expect(match('fr-CA')).toBe('fr');
    expect(match('de-AT')).toBe('de');
    expect(match('ar-EG')).toBe('ar');
    expect(match('ur-PK')).toBe('ur');
    expect(match('hi-IN')).toBe('hi');
    expect(match('ru-RU')).toBe('ru');
  });

  it('maps every Chinese tag to Simplified Chinese', () => {
    expect(match('zh-CN')).toBe('zh');
    expect(match('zh-Hans-CN')).toBe('zh');
    expect(match('zh-Hans')).toBe('zh');
    expect(match('zh-TW')).toBe('zh');
  });

  it('understands underscores and old codes', () => {
    expect(match('pt_BR')).toBe('pt');
    expect(match('in-ID')).toBe('id');
    expect(match('id-ID')).toBe('id');
  });

  it('prefers languageCode when the system reports it', () => {
    expect(matchLocales([{ languageTag: 'xx-YY', languageCode: 'de' }], ALL_LANGUAGES, 'en')).toBe('de');
    expect(matchLocales([{ languageTag: 'de-DE', languageCode: null }], ALL_LANGUAGES, 'en')).toBe('de');
  });

  it('walks the ordered list and takes the first shipped language', () => {
    expect(match('it-IT', 'nl-NL', 'fr-FR', 'de-DE')).toBe('fr');
    expect(match('ja-JP', 'ur-PK')).toBe('ur');
  });

  it('falls back to English', () => {
    expect(match('ja-JP', 'ko-KR')).toBe('en');
    expect(match()).toBe('en');
    expect(match('')).toBe('en');
  });

  it('only offers available languages', () => {
    expect(matchLocales(tags('ru-RU', 'de-DE'), ['en', 'de'] as const, 'en')).toBe('de');
  });

  it('marks exactly Arabic and Urdu as right to left', () => {
    expect([...RTL_CODES].sort()).toEqual(['ar', 'ur']);
  });
});
