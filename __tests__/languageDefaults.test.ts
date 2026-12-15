// languageDefaults.test.ts - OCR and translation defaults follow the app language, and
// app.config.ts declares exactly the app's 11 languages to the operating system.
import getConfig, { SUPPORTED_LOCALES } from '../app.config';
import { ALL_LANGUAGES, matchLocales } from '../src/i18n/languages';
import { defaultTranslatePair, ocrLanguagesFor, OCR_LANGUAGES } from '../src/services/languageDefaults';
import { TESSERACT_LANG } from '../src/services/tesseract';
import { TRANSLATE_LANGUAGES } from '../src/services/translate';

describe('reading (OCR) defaults', () => {
  it('reads English and German plus the app language', () => {
    expect(ocrLanguagesFor('en')).toEqual(['en', 'de']);
    expect(ocrLanguagesFor('de')).toEqual(['en', 'de']);
    expect(ocrLanguagesFor('ru')).toEqual(['en', 'de', 'ru']);
    expect(ocrLanguagesFor('zh')).toEqual(['en', 'de', 'zh']);
    expect(ocrLanguagesFor('ur')).toEqual(['en', 'de', 'ur']);
    expect(ocrLanguagesFor('xx')).toEqual(['en', 'de']);
  });

  it('can read every app language, each with a Tesseract data file', () => {
    for (const lang of ALL_LANGUAGES) expect(OCR_LANGUAGES).toContain(lang);
    for (const lang of OCR_LANGUAGES) expect(TESSERACT_LANG[lang]).toMatch(/^[a-z_]+$/);
  });
});

describe('translation defaults', () => {
  it('translates into the app language', () => {
    expect(defaultTranslatePair('ur', TRANSLATE_LANGUAGES)).toEqual({ from: 'en', to: 'ur' });
    expect(defaultTranslatePair('zh', TRANSLATE_LANGUAGES)).toEqual({ from: 'en', to: 'zh' });
    expect(defaultTranslatePair('de', TRANSLATE_LANGUAGES)).toEqual({ from: 'en', to: 'de' });
  });

  it('uses German -> English for English users and unknown languages', () => {
    expect(defaultTranslatePair('en', TRANSLATE_LANGUAGES)).toEqual({ from: 'de', to: 'en' });
    expect(defaultTranslatePair('xx', TRANSLATE_LANGUAGES)).toEqual({ from: 'de', to: 'en' });
  });

  it('offers every app language as a translation language', () => {
    for (const lang of ALL_LANGUAGES) expect(TRANSLATE_LANGUAGES).toContain(lang);
  });
});

describe('declared locales (app.config.ts)', () => {
  it('match the 11 app languages one to one', () => {
    const mapped = SUPPORTED_LOCALES.map((tag) =>
      matchLocales([{ languageTag: tag }], ALL_LANGUAGES, 'en' as (typeof ALL_LANGUAGES)[number]),
    );
    expect([...mapped].sort()).toEqual([...ALL_LANGUAGES].sort());
  });

  it('are passed to the expo-localization plugin with RTL support', () => {
    const config = getConfig({ config: {} } as Parameters<typeof getConfig>[0]);
    const entry = config.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-localization');
    expect(entry).toEqual(['expo-localization', { supportedLocales: SUPPORTED_LOCALES, supportsRTL: true }]);
  });
});
