// useThemeName.ts - Resolves the theme to draw: the user's choice from Settings, or the
// phone's light/dark setting when the choice is "system".
import { useColorScheme } from 'react-native';
import { useSettingsStore } from '../store/settingsStore';
import type { ThemeName } from '../theme';

export function useThemeName(): ThemeName {
  const mode = useSettingsStore((s) => s.themeMode);
  const system = useColorScheme();
  if (mode === 'system') return system === 'dark' ? 'dark' : 'light';
  return mode;
}
