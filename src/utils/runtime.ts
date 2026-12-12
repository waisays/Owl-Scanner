// runtime.ts - Where the app is running. Native-only features check these flags:
//   isWeb        browser preview (`npx expo start --web`)
//   isExpoGo     the Expo Go app from the store (design preview, no custom native code)
//   isNativeFull our own build (EAS dev client / APK / AAB) with every native module
// Native wrappers in src/native additionally probe each module's registration, so a
// wrong guess here can never load a missing module.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

export const isWeb = Platform.OS === 'web';
export const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
  // Older field, still set by Expo Go; kept as a second signal.
  (Constants as { appOwnership?: string | null }).appOwnership === 'expo';
export const isNativeFull = !isWeb && !isExpoGo;
