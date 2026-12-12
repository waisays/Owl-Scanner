// haptics.ts - Light tactile feedback that respects the user's "Haptic feedback" setting.
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../store/settingsStore';

const enabled = (): boolean => useSettingsStore.getState().hapticsEnabled;

export function tapFeedback(): void {
  if (!enabled()) return;
  // Haptics may be unavailable (e.g. emulator); failures are harmless and ignored.
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

export function strongFeedback(): void {
  if (!enabled()) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
}

/** Very light tick for picking an option in a list or sheet. */
export function selectionFeedback(): void {
  if (!enabled()) return;
  Haptics.selectionAsync().catch(() => undefined);
}

/** Short warning buzz that accompanies error messages. */
export function errorFeedback(): void {
  if (!enabled()) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
}

export function successFeedback(): void {
  if (!enabled()) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
