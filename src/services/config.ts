// config.ts - Typed access to optional runtime keys from app.config.ts `extra`
// (filled from .env / EAS env). Every key may be empty; features check `isConfigured`
// helpers and show a clear message instead of failing.
import Constants from 'expo-constants';

type Extra = {
  apiUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  revenueCatAndroidKey?: string;
  revenueCatIosKey?: string;
  googleWebClientId?: string;
  admobBannerAndroid?: string;
  admobInterstitialAndroid?: string;
  adsEnabled?: string;
  solverApiUrl?: string;
  solverApiKey?: string;
  solverModel?: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

const read = (value: string | undefined): string => (value ?? '').trim();

export const appConfig = {
  /** PocketBase base URL without a trailing slash (empty only if misconfigured). */
  apiUrl: read(extra.apiUrl).replace(/\/+$/, ''),
  supabaseUrl: read(extra.supabaseUrl),
  supabaseAnonKey: read(extra.supabaseAnonKey),
  revenueCatAndroidKey: read(extra.revenueCatAndroidKey),
  revenueCatIosKey: read(extra.revenueCatIosKey),
  googleWebClientId: read(extra.googleWebClientId),
  admobBannerAndroid: read(extra.admobBannerAndroid),
  admobInterstitialAndroid: read(extra.admobInterstitialAndroid),
  /** Raw ads switch value; read it through adsSwitchOn() in src/config/ads.ts. */
  adsEnabled: read(extra.adsEnabled),
  solverApiUrl: read(extra.solverApiUrl),
  solverApiKey: read(extra.solverApiKey),
  solverModel: read(extra.solverModel),
} as const;

export const isSupabaseConfigured = (): boolean =>
  appConfig.supabaseUrl.length > 0 && appConfig.supabaseAnonKey.length > 0;
