// app.config.ts - Expo app configuration for Owl Scanner.
// Reads optional keys from environment variables (see .env.example) and falls back to
// Google's official AdMob TEST ids so a development build works without any account.
import type { ConfigContext, ExpoConfig } from 'expo/config';

// Official Google AdMob sample app ids (safe for development, never earn money).
const ADMOB_TEST_ANDROID_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const ADMOB_TEST_IOS_APP_ID = 'ca-app-pub-3940256099942544~1458002511';

// Google Sign-In on iOS needs a reversed client id URL scheme. Android only needs the
// web client id at runtime. This fallback keeps prebuild working until the user adds one.
const GOOGLE_IOS_URL_SCHEME_FALLBACK = 'com.googleusercontent.apps.owlscanner-not-configured';

// The project's PocketBase server (backend/SETUP.md). EXPO_PUBLIC_API_URL overrides it.
const DEFAULT_API_URL = 'https://owl.pdfsimpler.com';

// The app's 11 languages (src/i18n/languages.ts ALL_LANGUAGES; a jest test keeps both
// lists equal). Declared so Android 13+ lists Owl Scanner under per-app language settings
// and iOS shows the languages in its settings. Simplified Chinese is tagged with its script.
export const SUPPORTED_LOCALES = ['en', 'de', 'ur', 'es', 'fr', 'pt', 'ru', 'zh-Hans', 'hi', 'ar', 'id'];

const NAVY = '#0E1420';
const AMBER = '#FFB020';

const env = (key: string): string => (process.env[key] ?? '').trim();

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Owl Scanner',
  slug: 'owl-scanner',
  scheme: 'owlscanner',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: NAVY,
  primaryColor: AMBER,
  ios: {
    bundleIdentifier: 'com.owlscanner.app',
    supportsTablet: true,
    infoPlist: {
      NSCameraUsageDescription:
        'Owl Scanner uses the camera to scan documents, QR codes and barcodes.',
      NSPhotoLibraryUsageDescription:
        'Owl Scanner needs access to your photos to import images as documents.',
      NSPhotoLibraryAddUsageDescription:
        'Owl Scanner saves exported scans and images to your photo library.',
      NSFaceIDUsageDescription: 'Owl Scanner uses Face ID to unlock your locked documents.',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: 'com.owlscanner.app',
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: NAVY,
    },
    predictiveBackGestureEnabled: false,
    permissions: [
      'android.permission.CAMERA',
      'android.permission.USE_BIOMETRIC',
      'android.permission.USE_FINGERPRINT',
      'android.permission.INTERNET',
    ],
    // Added by libraries but not needed: pictures are chosen with the system photo picker
    // and saving our own pictures needs no permission since Android 10. Google Play
    // restricts the media permissions to apps that cannot work without them.
    blockedPermissions: [
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
    ],
    // Documents stay on the phone: no copy (Vault included) in the Google account backup.
    allowBackup: false,
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-dev-client',
    'expo-sqlite',
    'expo-sharing',
    [
      'expo-localization',
      {
        supportedLocales: SUPPORTED_LOCALES,
        // Arabic and Urdu: let the native layout mirror (the app switches it at runtime).
        supportsRTL: true,
      },
    ],
    'expo-status-bar',
    'expo-secure-store',
    'expo-web-browser',
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: NAVY,
        dark: { image: './assets/splash-icon.png', backgroundColor: NAVY },
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 24,
        },
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Owl Scanner uses the camera to scan documents.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: 'Owl Scanner needs access to your photos to import images as documents.',
        cameraPermission: 'Owl Scanner uses the camera to scan documents.',
        microphonePermission: false,
      },
    ],
    [
      'expo-media-library',
      {
        photosPermission: 'Owl Scanner needs access to your photos to import images as documents.',
        savePhotosPermission: 'Owl Scanner saves exported scans and images to your photo library.',
        isAccessMediaLocationEnabled: false,
        granularPermissions: [],
      },
    ],
    [
      'expo-local-authentication',
      { faceIDPermission: 'Owl Scanner uses Face ID to unlock your locked documents.' },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: AMBER,
      },
    ],
    [
      'react-native-document-scanner-plugin',
      { cameraPermission: 'Owl Scanner uses the camera to scan documents.' },
    ],
    'react-native-blob-util',
    [
      'react-native-google-mobile-ads',
      {
        androidAppId: env('ADMOB_ANDROID_APP_ID') || ADMOB_TEST_ANDROID_APP_ID,
        iosAppId: env('ADMOB_IOS_APP_ID') || ADMOB_TEST_IOS_APP_ID,
        userTrackingUsageDescription:
          'This identifier is used to show you more relevant ads. Owl Scanner Pro removes ads.',
      },
    ],
    [
      '@react-native-google-signin/google-signin',
      { iosUrlScheme: env('GOOGLE_IOS_URL_SCHEME') || GOOGLE_IOS_URL_SCHEME_FALLBACK },
    ],
  ],
  extra: {
    ...config.extra, // keeps extra.eas.projectId written to app.json by `eas init`
    // Public runtime values. EXPO_PUBLIC_* vars are also inlined by Metro directly.
    // Owl Scanner backend (PocketBase). Not a secret: defaults to the project's server.
    apiUrl: env('EXPO_PUBLIC_API_URL') || DEFAULT_API_URL,
    supabaseUrl: env('EXPO_PUBLIC_SUPABASE_URL'),
    supabaseAnonKey: env('EXPO_PUBLIC_SUPABASE_ANON_KEY'),
    revenueCatAndroidKey: env('EXPO_PUBLIC_REVENUECAT_ANDROID_KEY'),
    revenueCatIosKey: env('EXPO_PUBLIC_REVENUECAT_IOS_KEY'),
    googleWebClientId: env('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID'),
    admobBannerAndroid: env('EXPO_PUBLIC_ADMOB_BANNER_ANDROID'),
    admobInterstitialAndroid: env('EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID'),
    // Ads switch: '0' / 'false' / 'off' turns every ad off (free plan included).
    adsEnabled: env('EXPO_PUBLIC_ADS_ENABLED'),
    solverApiUrl: env('EXPO_PUBLIC_SOLVER_API_URL'),
    solverApiKey: env('EXPO_PUBLIC_SOLVER_API_KEY'),
    solverModel: env('EXPO_PUBLIC_SOLVER_MODEL'),
  },
});
