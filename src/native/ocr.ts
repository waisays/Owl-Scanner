// ocr.ts - On-demand access to @react-native-ml-kit/text-recognition. null in Expo Go and
// on the web. The package exports a Proxy that throws when its native module is missing,
// so we also check that the native module is really registered.
import { NativeModules } from 'react-native';
import { lazyOptional } from './loadOptional';

export type TextRecognitionModule = typeof import('@react-native-ml-kit/text-recognition');

export const getTextRecognition = lazyOptional<TextRecognitionModule>(
  '@react-native-ml-kit/text-recognition',
  () => {
    if (!NativeModules.TextRecognition) throw new Error('TextRecognition native module missing');
    return require('@react-native-ml-kit/text-recognition') as TextRecognitionModule;
  },
);

export const isOcrAvailable = (): boolean => getTextRecognition() !== null;
