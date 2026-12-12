// notifications.ts - On-demand access to expo-notifications. Importing it registers a
// push-token listener, which Expo Go on Android no longer supports (it reports an error)
// and the web only warns about, so it is loaded only in the full app.
import { lazyOptional } from './loadOptional';

export type NotificationsModule = typeof import('expo-notifications');

export const getNotifications = lazyOptional<NotificationsModule>(
  'expo-notifications',
  [{ expo: 'ExpoNotificationPermissionsModule' }],
  () => require('expo-notifications') as NotificationsModule,
);
