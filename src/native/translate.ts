// translate.ts - On-demand access to @react-native-ml-kit/translate-text. null in Expo Go
// and on the web (the package's Proxy would throw on first use there).
import { lazyOptional } from './loadOptional';

export type TranslateTextModule = typeof import('@react-native-ml-kit/translate-text');

export const getTranslateText = lazyOptional<TranslateTextModule>(
  '@react-native-ml-kit/translate-text',
  [{ legacy: 'TranslateText' }],
  () => require('@react-native-ml-kit/translate-text') as TranslateTextModule,
);

export const isTranslateAvailable = (): boolean => getTranslateText() !== null;
