// direction.ts - Layout direction helpers for right-to-left languages (Arabic, Urdu).
//
// Two directions exist at runtime:
//   - the LANGUAGE direction: the app root sets the Yoga `direction` style from the active
//     language, so every flex row, alignment and margin mirrors the moment the language
//     changes (see App.tsx);
//   - the NATIVE direction (I18nManager.isRTL): fixed when the app starts. Some parts read
//     only this one, for example FlatList's horizontal scroll maths and system gestures.
// After switching between an LTR and an RTL language both differ until the next start.
// The helpers below keep swipeable lists correct in that window, and Settings offers a
// one-tap restart that makes them equal again.
import { useEffect, useState } from 'react';
import { I18nManager } from 'react-native';
import i18n, { isRtlLanguage } from './index';

export type LayoutDirection = 'ltr' | 'rtl';

const directionOf = (lang: string | undefined): LayoutDirection => (isRtlLanguage(lang ?? 'en') ? 'rtl' : 'ltr');

/** The native direction the app started with. */
export const nativeDirection = (): LayoutDirection => (I18nManager.isRTL ? 'rtl' : 'ltr');

/**
 * Direction of the active language. Listens to i18next directly (not useTranslation),
 * so it also works in the app root before i18n has finished starting.
 */
export function useLayoutDirection(): LayoutDirection {
  const [direction, setDirection] = useState<LayoutDirection>(directionOf(i18n.language));
  useEffect(() => {
    const onChange = (lng: string) => setDirection(directionOf(lng));
    i18n.on('languageChanged', onChange);
    // The language may have changed between the first render and this effect.
    setDirection(directionOf(i18n.language));
    return () => i18n.off('languageChanged', onChange);
  }, []);
  return direction;
}

/** True when the language direction differs from the native one (restart pending). */
export const directionNeedsRestart = (language: LayoutDirection, native: LayoutDirection = nativeDirection()): boolean =>
  language !== native;

/**
 * Props for a horizontal, swipeable FlatList (pager). FlatList computes scroll offsets
 * from the NATIVE direction, so the list itself is laid out in that direction; when the
 * language direction differs, `inverted` mirrors it, so page 1 sits at the reading start
 * (right in Arabic/Urdu) and swiping towards the reading end goes forward.
 */
export function pagerDirectionProps(
  language: LayoutDirection,
  native: LayoutDirection = nativeDirection(),
): { inverted: boolean; style: { direction: LayoutDirection } } {
  return { inverted: language !== native, style: { direction: native } };
}
