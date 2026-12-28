// RootStack.tsx - Top-level native stack: the tab shell plus screens that cover the tabs
// (Scan sheet, scan review, document, folder, page viewer, page editor and Settings). Also defines
// the navigation theme from src/theme.
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type NavigationState,
  type Theme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { useLayoutDirection } from '../i18n/direction';
import { useCloudSync } from '../services/sync';
import { DocumentScreen } from '../screens/document/DocumentScreen';
import { PageEditorScreen } from '../screens/document/PageEditorScreen';
import { ReadTextScreen } from '../screens/document/ReadTextScreen';
import { TranslateScreen } from '../screens/document/TranslateScreen';
import { PageViewerScreen } from '../screens/document/PageViewerScreen';
import { FolderScreen } from '../screens/library/FolderScreen';
import { TrashScreen } from '../screens/library/TrashScreen';
import { AboutScreen } from '../screens/profile/AboutScreen';
import { VaultScreen } from '../screens/library/VaultScreen';
import { ScanReviewScreen } from '../screens/scan/ScanReviewScreen';
import { CameraCaptureScreen } from '../screens/scan/CameraCaptureScreen';
import { DraftCropScreen } from '../screens/scan/DraftCropScreen';
import { ScanScreen } from '../screens/scan/ScanScreen';
import { PaywallScreen } from '../screens/paywall/PaywallScreen';
import { CodeScannerScreen } from '../screens/tools/CodeScannerScreen';
import { PdfToolScreen } from '../screens/tools/PdfToolScreen';
import { ContactScreen } from '../screens/tools/ContactScreen';
import { RedactScreen } from '../screens/tools/RedactScreen';
import { SignScreen } from '../screens/tools/SignScreen';
import { GuideScreen } from '../screens/profile/GuideScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import { AccountScreen } from '../screens/profile/AccountScreen';
import { colors, getThemeName } from '../theme';
import { BottomTabs } from './BottomTabs';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/** Navigation colors from the active theme (built on each mount, so it follows theme switches). */
function navigationTheme(): Theme {
  const base = getThemeName() === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.secondary,
    },
  };
}

// Switching the theme re-mounts the app (see ThemeGate in App.tsx). The last navigation
// state is kept here so the user stays on the same screen, e.g. Settings.
let savedNavState: NavigationState | undefined;

export function RootStack() {
  const { t } = useTranslation();
  // The header (title, back arrow, header buttons) and the push animation follow the
  // language direction, so Arabic and Urdu read right to left without a restart.
  const direction = useLayoutDirection();
  // The main app is only shown when signed in, so the cloud copy uploads from here.
  useCloudSync();
  return (
    <NavigationContainer
      theme={navigationTheme()}
      direction={direction}
      initialState={savedNavState}
      onStateChange={(state) => {
        savedNavState = state;
      }}
    >
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.accent,
          headerTitleStyle: { color: colors.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
          animation: direction === 'rtl' ? 'slide_from_left' : 'slide_from_right',
        }}
      >
        <Stack.Screen name="Tabs" component={BottomTabs} options={{ headerShown: false }} />
        <Stack.Screen
          name="Scan"
          component={ScanScreen}
          options={{ headerShown: false, presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="ScanReview"
          component={ScanReviewScreen}
          options={{ title: t('review.title') }}
        />
        <Stack.Screen
          name="CameraCapture"
          component={CameraCaptureScreen}
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="DraftCrop" component={DraftCropScreen} options={{ title: t('autocrop.title') }} />
        <Stack.Screen name="Document" component={DocumentScreen} options={{ title: '' }} />
        <Stack.Screen name="Folder" component={FolderScreen} options={{ title: '' }} />
        <Stack.Screen
          name="PageViewer"
          component={PageViewerScreen}
          options={{ title: '', animation: 'fade' }}
        />
        <Stack.Screen
          name="PageEditor"
          component={PageEditorScreen}
          options={{ title: t('editor.title') }}
        />
        <Stack.Screen name="ReadText" component={ReadTextScreen} options={{ title: t('ocr.title') }} />
        <Stack.Screen name="Translate" component={TranslateScreen} options={{ title: t('translate.title') }} />
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: t('settings.title') }}
        />
        <Stack.Screen name="Account" component={AccountScreen} options={{ title: t('account.title') }} />
        <Stack.Screen
          name="Paywall"
          component={PaywallScreen}
          options={{ title: '', presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="PdfTool" component={PdfToolScreen} options={{ title: '' }} />
        <Stack.Screen name="Sign" component={SignScreen} options={{ title: '' }} />
        <Stack.Screen name="Contact" component={ContactScreen} options={{ title: t('contact.title') }} />
        <Stack.Screen name="Redact" component={RedactScreen} options={{ title: t('toolbox.tool.redact.title') }} />
        <Stack.Screen name="Guide" component={GuideScreen} options={{ title: t('guide.title') }} />
        <Stack.Screen name="Trash" component={TrashScreen} options={{ title: t('trash.title') }} />
        <Stack.Screen name="About" component={AboutScreen} options={{ title: t('about.title') }} />
        <Stack.Screen name="Vault" component={VaultScreen} options={{ title: t('vault.title') }} />
        <Stack.Screen
          name="CodeScanner"
          component={CodeScannerScreen}
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
