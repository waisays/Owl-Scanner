// theme.ts - Switches the live theme and builds theme-aware style sheets.
//   applyTheme(name)  copies a palette into `colors` / `shadows` (called by ThemeGate in
//                     App.tsx before the app tree re-mounts with the new theme)
//   makeStyles(fn)    returns a getter that builds fn()'s StyleSheet once per theme.
//                     It holds no React state, so it is safe to call in any render code.
import { StyleSheet } from 'react-native';
import { colors, palettes, type ThemeName } from './colors';
import { shadows, shadowSets } from './shadows';

let current: ThemeName = 'light';

export const getThemeName = (): ThemeName => current;

export function applyTheme(name: ThemeName): void {
  current = name;
  Object.assign(colors, palettes[name]);
  Object.assign(shadows, shadowSets[name]);
}

// What StyleSheet.create accepts (React Native does not export this type by name).
type StyleInput = Parameters<typeof StyleSheet.create>[0];

// Same typing as StyleSheet.create: `S & StyleInput` gives the returned object literal a
// contextual type, so 'row' stays a literal instead of widening to string.
export function makeStyles<S extends StyleInput>(factory: () => S & StyleInput): () => Readonly<S> {
  let builtFor: ThemeName | null = null;
  let built: Readonly<S> | null = null;
  return () => {
    if (!built || builtFor !== current) {
      built = StyleSheet.create(factory());
      builtFor = current;
    }
    return built;
  };
}
