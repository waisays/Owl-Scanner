// useIsPro.ts - Reactive "is this account on Owl Pro?" for components (ads, badges).
// Same rule as usageStore.isPro(): server usage says Pro, or the account's plan is Pro,
// or (development builds only) the "Simulate Owl Pro" switch is on.
import { isPlanPro } from '../services/session';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { useUsageStore } from '../store/usageStore';

export function useIsPro(): boolean {
  const usagePro = useUsageStore((s) => s.pro);
  const planPro = useAuthStore((s) => isPlanPro(s.session?.user));
  const simulated = useSettingsStore((s) => s.devSimulatePro);
  return usagePro || planPro || (__DEV__ && simulated);
}
