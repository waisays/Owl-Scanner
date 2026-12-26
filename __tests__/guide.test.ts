// guide.test.ts - The in-app guide covers every Toolbox tool and is complete in every
// language: no missing texts, no unfilled {{placeholders}}, at least one step per feature.
import { createInstance } from 'i18next';
import { buildGuide } from '../src/config/guide';
import { ALL_LANGUAGES } from '../src/i18n/languages';

const load = (lang: string) => require(`../src/i18n/locales/${lang}.json`) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

it.each([...ALL_LANGUAGES])('is complete in %s', async (lang) => {
  const texts = load(lang);
  const i18n = createInstance();
  await i18n.init({ lng: lang, resources: { [lang]: { translation: texts } }, interpolation: { escapeValue: false } });
  const items = buildGuide(i18n.t as never).flatMap((g) => g.items);
  const ids = items.map((i) => i.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const tool of Object.keys(texts.toolbox.tool)) expect(ids).toContain(tool);
  for (const item of items) {
    expect(item.steps.length).toBeGreaterThan(0);
    for (const text of [item.title, item.about, ...item.steps]) {
      expect(text.trim()).not.toBe('');
      expect(text).not.toMatch(/\{\{|^[a-zA-Z]+(\.[a-zA-Z]+)+$/);
    }
  }
});
