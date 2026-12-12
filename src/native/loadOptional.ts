// loadOptional.ts - Loads a native-only package on demand, SAFELY.
// A try/catch around require() is not enough: React Native packages often call
// TurboModuleRegistry.getEnforcing() while their module is evaluated, and in development
// that error can still surface as a red screen. So before require() we PROBE whether the
// package's native part is registered in this runtime, using non-throwing lookups:
//   turbo:  TurboModuleRegistry.get(name)       (also finds legacy modules via interop)
//   legacy: NativeModules[name]
//   view:   UIManager.hasViewManagerConfig(name) (native UI components)
//   expo:   requireOptionalNativeModule(name)   (Expo modules)
// Every listed name must be present. In Expo Go and on the web nothing is probed or
// required at all; wrappers then return null and screens show a fallback.
import { requireOptionalNativeModule } from 'expo';
import { NativeModules, TurboModuleRegistry, UIManager } from 'react-native';
import { logError } from '../utils/errors';
import { isNativeFull } from '../utils/runtime';

export type NativeProbe =
  | { turbo: string }
  | { legacy: string }
  | { view: string }
  | { expo: string };

function isRegistered(probe: NativeProbe): boolean {
  try {
    if ('turbo' in probe) {
      return TurboModuleRegistry.get(probe.turbo) != null || NativeModules[probe.turbo] != null;
    }
    if ('legacy' in probe) {
      return NativeModules[probe.legacy] != null || TurboModuleRegistry.get(probe.legacy) != null;
    }
    if ('view' in probe) return UIManager.hasViewManagerConfig(probe.view);
    return requireOptionalNativeModule(probe.expo) != null;
  } catch {
    return false;
  }
}

/** True when this runtime has every native part listed (always false in Expo Go / web). */
export function hasNative(probes: readonly NativeProbe[]): boolean {
  return isNativeFull && probes.every(isRegistered);
}

/**
 * Returns a cached getter: the package is required only when every probe passes, and the
 * require happens at most once. null means "not available here".
 */
export function lazyOptional<T>(
  name: string,
  probes: readonly NativeProbe[],
  loader: () => T,
): () => T | null {
  let loaded = false;
  let value: T | null = null;
  return () => {
    if (loaded) return value;
    loaded = true;
    if (!hasNative(probes)) return null;
    try {
      value = loader();
    } catch (e) {
      logError(`native module ${name} unavailable`, e);
      value = null;
    }
    return value;
  };
}
