// camera.ts - On-demand access to react-native-vision-camera (custom camera modes, code
// reader, Count Cam in phase f). null in Expo Go and on the web.
import { lazyOptional } from './loadOptional';

export type VisionCameraModule = typeof import('react-native-vision-camera');

export const getVisionCamera = lazyOptional<VisionCameraModule>(
  'react-native-vision-camera',
  // VisionCamera 5 is built on Nitro; its core TurboModule must exist first.
  [{ turbo: 'NitroModules' }],
  () => require('react-native-vision-camera') as VisionCameraModule,
);

export const isVisionCameraAvailable = (): boolean => getVisionCamera() !== null;
