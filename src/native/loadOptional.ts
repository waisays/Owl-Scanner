// loadOptional.ts - Loads a native-only package on demand. Returns null when the
// package's native code is not in this runtime (Expo Go, web) or fails to initialise,
// so screens can show a friendly "needs the full app" card instead of crashing.
// Each wrapper in src/native/ calls this inside a function, never at import time.
import { logError } from '../utils/errors';
import { isNativeFull } from '../utils/runtime';

export function loadOptional<T>(name: string, loader: () => T): T | null {
  if (!isNativeFull) return null;
  try {
    return loader();
  } catch (e) {
    logError(`native module ${name} unavailable`, e);
    return null;
  }
}

/** Caches the result of loadOptional so the require runs at most once. */
export function lazyOptional<T>(name: string, loader: () => T): () => T | null {
  let loaded = false;
  let value: T | null = null;
  return () => {
    if (!loaded) {
      value = loadOptional(name, loader);
      loaded = true;
    }
    return value;
  };
}
