// ads.ts - The ads switch: the ONLY place that decides where and when ads may appear.
// Rules (Phase 6 of the plan):
//   - free plan only: Owl Pro never sees an ad (and is never asked for ad consent)
//   - never inside the scan flow: ads exist only on the calm browsing screens listed in
//     AD_PLACEMENTS; scan, review, corner adjust, camera, editor and tools have none
//   - one master switch (EXPO_PUBLIC_ADS_ENABLED=0 turns every ad off)
//   - release builds without a real AdMob unit id show NO ads (Google's test ads may not
//     ship in a store build); development builds fall back to Google's test banner
// Pure functions only, so the rules are unit tested (__tests__/ads.test.ts).

/** Screens that may show a banner. Scan-flow screens must never be added here. */
export const AD_PLACEMENTS = ['home', 'library', 'toolbox'] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];

/** Routes of the scan flow; listed so the test can prove none of them renders an ad. */
export const SCAN_FLOW_SCREENS = [
  'src/screens/scan/ScanScreen.tsx',
  'src/screens/scan/CameraCaptureScreen.tsx',
  'src/screens/scan/ScanReviewScreen.tsx',
  'src/screens/scan/DraftCropScreen.tsx',
] as const;

/**
 * Placeholder for the real AdMob banner unit id. Leave empty in git: the owner sets
 * EXPO_PUBLIC_ADMOB_BANNER_ANDROID in the EAS environment (see .env.example).
 */
export const ADMOB_BANNER_UNIT_PLACEHOLDER = '';

/** Reads the master switch: empty means on; 0 / false / off / no mean off. */
export function adsSwitchOn(raw: string): boolean {
  return !['0', 'false', 'off', 'no'].includes(raw.trim().toLowerCase());
}

/**
 * The banner unit id to request, or null when this build must not show ads.
 * `configured` is the env value, `testId` Google's official test banner id.
 */
export function bannerUnitId(configured: string, isDev: boolean, testId: string): string | null {
  const real = configured.trim() || ADMOB_BANNER_UNIT_PLACEHOLDER;
  if (real) return real;
  return isDev ? testId : null;
}

export type AdContext = {
  switchOn: boolean;
  isPro: boolean;
  /** The ads native module is in this build (false in Expo Go and on the web). */
  nativeAvailable: boolean;
  placement: string;
};

/** May this screen show a banner at all (before consent and loading)? */
export function adsAllowed(ctx: AdContext): boolean {
  if (!ctx.switchOn || ctx.isPro || !ctx.nativeAvailable) return false;
  return (AD_PLACEMENTS as readonly string[]).includes(ctx.placement);
}
