// translate.ts - On-demand access to @react-native-ml-kit/translate-text. null in Expo Go
// and on the web (the package's Proxy would throw on first use there).
import { NativeModules } from 'react-native';
import { lazyOptional } from './loadOptional';

export type TranslateTextModule = typeof import('@react-native-ml-kit/translate-text');

export const getTranslateText = lazyOptional<TranslateTextModule>(
  '@react-native-ml-kit/translate-text',
  () => {
    if (!NativeModules.TranslateText) throw new Error('TranslateText native module missing');
    return require('@react-native-ml-kit/translate-text') as TranslateTextModule;
  },
);

export const isTranslateAvailable = (): boolean => getTranslateText() !== null;
