// scripts.ts - Per-language text adjustments on top of the type scale (typography.ts).
// The app uses the platform system font, and Android and iOS fall back to their built-in
// Noto / system fonts for Arabic, Urdu, Devanagari (Hindi), Cyrillic and CJK (Chinese), so
// no font download is needed. Two things in the Latin-tuned scale would hurt those scripts:
//   - letterSpacing: extra or negative tracking breaks the joined letters of Arabic and
//     Urdu and the head line (shirorekha) of Devanagari, and squeezes CJK glyphs;
//   - lineHeight: Arabic-script and Devanagari glyphs reach far above and below Latin
//     ones (Urdu Nastaliq most of all), so Latin line heights would clip them.
// Pure functions without React Native imports, unit-tested in __tests__/scripts.test.ts.
import type { TextStyle } from 'react-native';

export type ScriptFamily = 'latin' | 'cyrillic' | 'arabic' | 'devanagari' | 'cjk';

const SCRIPT_OF: Record<string, ScriptFamily> = {
  ar: 'arabic',
  ur: 'arabic',
  hi: 'devanagari',
  ru: 'cyrillic',
  zh: 'cjk',
};

/** Writing system of an app language (Latin when unknown). */
export const scriptOf = (lang: string): ScriptFamily => SCRIPT_OF[lang] ?? 'latin';

/** Line height multiplier per language (Urdu's Nastaliq style needs the most room). */
const LINE_HEIGHT_FACTOR: Record<string, number> = {
  ur: 1.35,
  ar: 1.2,
  hi: 1.2,
  zh: 1.1,
};

/** Scripts whose letters must not be tracked apart. */
const NO_TRACKING: ReadonlySet<ScriptFamily> = new Set<ScriptFamily>(['arabic', 'devanagari', 'cjk']);

/**
 * The given text style adapted to a language. Returns the same object when nothing
 * changes (Latin and Cyrillic), so styles stay cheap for most users.
 */
export function scriptTextStyle(base: TextStyle, lang: string): TextStyle {
  const factor = LINE_HEIGHT_FACTOR[lang] ?? 1;
  const dropTracking = NO_TRACKING.has(scriptOf(lang)) && base.letterSpacing !== undefined && base.letterSpacing !== 0;
  if (factor === 1 && !dropTracking) return base;
  return {
    ...base,
    ...(dropTracking ? { letterSpacing: 0 } : null),
    ...(factor !== 1 && typeof base.lineHeight === 'number' ? { lineHeight: Math.ceil(base.lineHeight * factor) } : null),
  };
}
