// permissions.ts - One flow for every runtime permission:
//   1. already granted -> done
//   2. can still ask   -> explain why (rationale), then show the system prompt
//   3. denied forever  -> explain and offer an "Open settings" button
// Concrete helpers for camera, photos and notifications use this flow.
import { Alert, Linking, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import i18n from '../i18n';
import { getNotifications } from '../native/notifications';
import { logError } from './errors';

type PermissionState = { granted: boolean; canAskAgain: boolean };

type PermissionSpec = {
  get: () => Promise<PermissionState>;
  request: () => Promise<PermissionState>;
  title: string;
  rationale: string;
};

/** Shows a two-button dialog and resolves true when the user accepts. */
function confirm(title: string, message: string, acceptLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: i18n.t('common.notNow'), style: 'cancel', onPress: () => resolve(false) },
        { text: acceptLabel, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Opens the app's page in the system settings. */
export async function openAppSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch (e) {
    logError('openSettings', e);
  }
}

export async function ensurePermission(spec: PermissionSpec): Promise<boolean> {
  try {
    const current = await spec.get();
    if (current.granted) return true;

    if (current.canAskAgain) {
      const proceed = await confirm(spec.title, spec.rationale, i18n.t('common.ok'));
      if (!proceed) return false;
      const result = await spec.request();
      if (result.granted) return true;
      if (result.canAskAgain) return false; // user said no this time; ask again later
    }

    // Permanently denied: the only way forward is the settings app.
    const open = await confirm(
      i18n.t('permissions.deniedTitle'),
      `${spec.rationale}\n\n${i18n.t('permissions.deniedBody')}`,
      i18n.t('common.openSettings'),
    );
    if (open) await openAppSettings();
    return false;
  } catch (e) {
    logError('ensurePermission', e);
    return false;
  }
}

export const ensureCameraPermission = (): Promise<boolean> =>
  ensurePermission({
    get: ImagePicker.getCameraPermissionsAsync,
    request: ImagePicker.requestCameraPermissionsAsync,
    title: i18n.t('permissions.cameraTitle'),
    rationale: i18n.t('permissions.cameraRationale'),
  });

/** Saving our own pictures needs no permission from Android 10 (API 29) on. */
export const ensureMediaPermission = async (): Promise<boolean> => {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 29) return true;
  return ensurePermission({
    get: () => MediaLibrary.getPermissionsAsync(true),
    request: () => MediaLibrary.requestPermissionsAsync(true),
    title: i18n.t('permissions.mediaTitle'),
    rationale: i18n.t('permissions.mediaRationale'),
  });
};

/** false without asking when notifications are unavailable (Expo Go, web preview). */
export const ensureNotificationPermission = async (): Promise<boolean> => {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  return ensurePermission({
    get: () => Notifications.getPermissionsAsync(),
    request: () => Notifications.requestPermissionsAsync(),
    title: i18n.t('permissions.notificationsTitle'),
    rationale: i18n.t('permissions.notificationsRationale'),
  });
};
