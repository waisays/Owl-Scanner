// runtime.ts - Where the app is running. Native-only features check these flags:
//   isWeb        browser preview (`npx expo start --web`)
//   isExpoGo     the Expo Go app from the store (design preview, no custom native code)
//   isNativeFull our own build (EAS dev client / APK / AAB) with every native module
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

export const isWeb = Platform.OS === 'web';
export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
export const isNativeFull = !isWeb && !isExpoGo;
