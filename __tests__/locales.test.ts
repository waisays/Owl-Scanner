// locales.test.ts - Completeness of the 11 translation files against en.json. Fails on:
// missing keys, extra keys (left over after a rename), empty strings, missing plural forms
// for the language (Intl.PluralRules, e.g. Arabic needs zero/one/two/few/many/other),
// {{placeholders}} that are dropped or invented, and languages that are not registered in
// i18next. Same rules as `node scripts/check-locales.js <lang>`, but for every language.
import i18n, { initI18n, SUPPORTED_LANGUAGES } from '../src/i18n';
import { ALL_LANGUAGES, ENDONYMS, type LanguageCode } from '../src/i18n/languages';

type Tree = { [key: string]: string | Tree };

const FILES: Record<LanguageCode, Tree> = {
  en: require('../src/i18n/locales/en.json'),
  de: require('../src/i18n/locales/de.json'),
  ur: require('../src/i18n/locales/ur.json'),
  es: require('../src/i18n/locales/es.json'),
  fr: require('../src/i18n/locales/fr.json'),
  pt: require('../src/i18n/locales/pt.json'),
  ru: require('../src/i18n/locales/ru.json'),
  zh: require('../src/i18n/locales/zh.json'),
  hi: require('../src/i18n/locales/hi.json'),
  ar: require('../src/i18n/locales/ar.json'),
  id: require('../src/i18n/locales/id.json'),
};

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/** Flattens nested JSON into dotted keys: { a: { b: 'x' } } -> { 'a.b': 'x' }. */
function flatten(tree: Tree, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out[path] = value;
    else flatten(value, path, out);
  }
  return out;
}

/** Base key (plural suffix removed) -> the full keys that belong to it. */
function byBase(flat: Record<string, string>): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const key of Object.keys(flat)) {
    const base = key.replace(PLURAL_SUFFIX, '');
    map.set(base, [...(map.get(base) ?? []), key]);
  }
  return map;
}

const placeholders = (text: string): string[] => [...new Set(text.match(/\{\{\s*\w+\s*\}\}/g) ?? [])].sort();

const en = flatten(FILES.en);
const enBase = byBase(en);

describe('language registration', () => {
  it('registers every language in i18next', () => {
    expect([...SUPPORTED_LANGUAGES].sort()).toEqual([...ALL_LANGUAGES].sort());
  });

  it('has an own-language name for every language', () => {
    for (const lang of ALL_LANGUAGES) expect(ENDONYMS[lang].trim().length).toBeGreaterThan(0);
  });

  it('switches to every language at runtime', async () => {
    await initI18n('en');
    for (const lang of SUPPORTED_LANGUAGES) {
      await i18n.changeLanguage(lang);
      // A real translation comes back, not the key itself.
      expect(i18n.t('tabs.home')).toBe(flatten(FILES[lang])['tabs.home']);
    }
    await i18n.changeLanguage('en');
  });
});

describe('en.json', () => {
  it('has no empty strings', () => {
    expect(Object.entries(en).filter(([, v]) => v.trim() === '').map(([k]) => k)).toEqual([]);
  });
});

describe.each(ALL_LANGUAGES.filter((l) => l !== 'en'))('%s.json', (lang) => {
  const loc = flatten(FILES[lang]);
  const locBase = byBase(loc);
  const categories = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;

  it('has no missing keys', () => {
    expect([...enBase.keys()].filter((b) => !locBase.has(b))).toEqual([]);
  });

  it('has no extra keys', () => {
    expect([...locBase.keys()].filter((b) => !enBase.has(b))).toEqual([]);
  });

  it('has every plural form the language needs', () => {
    const missing: string[] = [];
    for (const [base, keys] of enBase) {
      if (!keys.some((k) => PLURAL_SUFFIX.test(k))) continue;
      for (const category of categories) if (!(`${base}_${category}` in loc)) missing.push(`${base}_${category}`);
    }
    expect(missing).toEqual([]);
  });

  it('has no empty strings', () => {
    expect(Object.entries(loc).filter(([, v]) => v.trim() === '').map(([k]) => k)).toEqual([]);
  });

  it('keeps the {{placeholders}} of English', () => {
    const problems: string[] = [];
    for (const [key, text] of Object.entries(loc)) {
      // Plural forms are compared with English "_other" ({{count}} may be written out in "one").
      const source = en[key] ?? en[key.replace(PLURAL_SUFFIX, '_other')];
      if (source === undefined) continue;
      const want = placeholders(source).filter((p) => !p.includes('count'));
      const have = placeholders(text);
      for (const p of want) if (!have.includes(p)) problems.push(`${key}: missing ${p}`);
      for (const p of have) if (!placeholders(source).includes(p) && !p.includes('count')) problems.push(`${key}: unknown ${p}`);
    }
    expect(problems).toEqual([]);
  });
});
