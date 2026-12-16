// SettingsScreen.tsx - Appearance (light / dark / follow the phone), language (Automatic =
// follow the phone, or a fixed language), app lock, haptic feedback and clearing temporary
// files. Theme and language changes (including right-to-left) apply instantly.
import { Switch, View } from 'react-native';
import { reloadAppAsync } from 'expo';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../components/AppText';
import { Card } from '../../components/Card';
import { BRAND, COMPANY } from '../../config/brand';
import { Icon, type IconName } from '../../components/Icon';
import { ListItem } from '../../components/ListItem';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import {
  changeLanguage,
  detectDeviceLanguage,
  languageName,
  resolveLanguage,
  SUPPORTED_LANGUAGES,
  type Language,
} from '../../i18n';
import { directionNeedsRestart, useLayoutDirection } from '../../i18n/direction';
import type { RootStackScreenProps } from '../../navigation/types';
import { useIsPro } from '../../hooks/useIsPro';
import { showAdPrivacyOptions } from '../../services/ads';
import { authenticate, canAuthenticate } from '../../services/biometrics';
import { successFeedback } from '../../services/haptics';
import { useAdsStore } from '../../store/adsStore';
import { useSettingsStore, type ThemeMode } from '../../store/settingsStore';
import { showToast } from '../../store/toastStore';
import { colors } from '../../theme';
import { logError, userMessage } from '../../utils/errors';
import { clearTempDir } from '../../utils/paths';

const THEME_MODES: { mode: ThemeMode; icon: IconName }[] = [
  { mode: 'light', icon: 'sun' },
  { mode: 'dark', icon: 'moon' },
  { mode: 'system', icon: 'device' },
];

export function SettingsScreen({ navigation }: RootStackScreenProps<'Settings'>) {
  const { t, i18n } = useTranslation();
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = useSettingsStore((s) => s.setHapticsEnabled);
  const autoCrop = useSettingsStore((s) => s.autoCrop);
  const setAutoCrop = useSettingsStore((s) => s.setAutoCrop);
  const themeMode = useSettingsStore((s) => s.themeMode);
  const appLock = useSettingsStore((s) => s.appLock);
  const devSimulatePro = useSettingsStore((s) => s.devSimulatePro);
  const setAppLock = useSettingsStore((s) => s.setAppLock);
  // Google's consent rules: users who saw the ad consent form can change their choice here.
  const adPrivacy = useAdsStore((s) => s.privacyOptions);
  const isPro = useIsPro();

  /** Turning the lock on (or off) needs a successful check, so nobody locks you out. */
  const toggleAppLock = async (next: boolean) => {
    if (!(await canAuthenticate())) {
      showToast(t('lock.noScreenLock'), 'error');
      return;
    }
    if (await authenticate(t('lock.confirmReason'))) {
      setAppLock(next);
      successFeedback();
      showToast(next ? t('lock.enabled') : t('lock.disabled'), 'success');
    }
  };
  const setThemeMode = useSettingsStore((s) => s.setThemeMode);

  const savedLanguage = useSettingsStore((s) => s.language);
  // After switching between left-to-right and right-to-left languages, screens mirror at
  // once but system parts (back gesture, list scrolling maths) wait for the next start.
  const needsRestart = directionNeedsRestart(useLayoutDirection());

  const restartApp = () => {
    reloadAppAsync('layout direction changed').catch((e: unknown) => {
      logError('settings.restart', e);
      showToast(userMessage(e), 'error');
    });
  };

  /** lang null = Automatic (follow the phone). The UI switches instantly. */
  const selectLanguage = async (lang: Language | null) => {
    if (lang === savedLanguage) return;
    try {
      setLanguage(lang);
      await changeLanguage(resolveLanguage(lang));
      successFeedback();
      showToast(t('settings.languageChanged'), 'success');
    } catch (e) {
      logError('settings.language', e);
      showToast(userMessage(e), 'error');
    }
  };

  const clearCache = () => {
    try {
      clearTempDir();
      showToast(t('settings.cacheCleared'), 'success');
    } catch (e) {
      logError('settings.clearCache', e);
      showToast(userMessage(e), 'error');
    }
  };

  return (
    <Screen edges={['bottom']}>
      <SectionHeader title={t('settings.appearance')} />
      <Card>
        {THEME_MODES.map(({ mode, icon }) => (
          <ListItem
            key={mode}
            icon={icon}
            iconColor={mode === themeMode ? 'accent' : 'textFaint'}
            title={t(`settings.theme.${mode}`)}
            onPress={() => {
              if (mode === themeMode) return;
              successFeedback();
              setThemeMode(mode);
            }}
            trailing={mode === themeMode ? <Icon name="check" size={20} color={colors.accent} /> : <View />}
          />
        ))}
      </Card>

      <SectionHeader title={t('settings.language')} />
      <Card>
        {needsRestart ? (
          <ListItem
            icon="info"
            iconColor="accent"
            title={t('settings.directionRestartTitle')}
            subtitle={t('settings.directionRestartHint')}
            onPress={restartApp}
            trailing={
              <AppText variant="bodyStrong" color="accent">
                {t('settings.restartNow')}
              </AppText>
            }
          />
        ) : null}
        <ListItem
          icon="device"
          iconColor={savedLanguage === null ? 'accent' : 'textFaint'}
          title={t('settings.languageAuto')}
          subtitle={t('settings.languageAutoHint', { language: languageName(detectDeviceLanguage()) })}
          onPress={() => void selectLanguage(null)}
          trailing={savedLanguage === null ? <Icon name="check" size={20} color={colors.accent} /> : <View />}
        />
        {SUPPORTED_LANGUAGES.map((lang) => (
          <ListItem
            key={lang}
            icon="globe"
            iconColor={lang === savedLanguage ? 'accent' : 'textFaint'}
            title={languageName(lang)}
            onPress={() => void selectLanguage(lang)}
            trailing={lang === savedLanguage ? <Icon name="check" size={20} color={colors.accent} /> : <View />}
          />
        ))}
      </Card>

      <SectionHeader title={t('settings.general')} />
      <Card>
        <ListItem
          icon="vibrate"
          iconColor="secondary"
          title={t('settings.haptics')}
          subtitle={t('settings.hapticsHint')}
          trailing={
            <Switch
              value={hapticsEnabled}
              onValueChange={setHapticsEnabled}
              trackColor={{ false: colors.surfaceRaised, true: colors.accentGlow }}
              thumbColor={hapticsEnabled ? colors.accent : colors.textMuted}
            />
          }
        />
        <ListItem
          icon="crop"
          iconColor="accent"
          title={t('autocrop.setting')}
          subtitle={t('autocrop.settingHint')}
          trailing={
            <Switch
              value={autoCrop}
              onValueChange={setAutoCrop}
              trackColor={{ false: colors.surfaceRaised, true: colors.accentGlow }}
              thumbColor={autoCrop ? colors.accent : colors.textMuted}
            />
          }
        />
      </Card>

      <SectionHeader title={t('lock.section')} />
      <Card>
        <ListItem
          icon="lock"
          iconColor="accent"
          title={t('lock.setting')}
          subtitle={t('lock.settingHint')}
          trailing={
            <Switch
              value={appLock}
              onValueChange={(v) => void toggleAppLock(v)}
              trackColor={{ false: colors.surfaceRaised, true: colors.accentGlow }}
              thumbColor={appLock ? colors.accent : colors.textMuted}
              accessibilityLabel={t('lock.setting')}
            />
          }
        />
        {adPrivacy && !isPro ? (
          <ListItem
            icon="eye"
            iconColor="secondary"
            title={t('ads.privacy')}
            subtitle={t('ads.privacyHint')}
            showChevron
            onPress={() => {
              showAdPrivacyOptions()
                .then((shown) => {
                  if (!shown) showToast(t('errors.fullAppOnly'), 'error');
                })
                .catch((e: unknown) => {
                  logError('settings.adPrivacy', e);
                  showToast(userMessage(e), 'error');
                });
            }}
          />
        ) : null}
      </Card>

      {/* Development builds only: test Pro behaviour (no limit) without a real purchase. */}
      {__DEV__ ? (
        <>
          <SectionHeader title={t('settings.devSection')} />
          <Card>
            <ListItem
              icon="star"
              iconColor="accent"
              title={t('settings.devSimulatePro')}
              subtitle={t('settings.devSimulateProHint')}
              trailing={
                <Switch
                  value={devSimulatePro}
                  onValueChange={(v) => useSettingsStore.getState().setDevSimulatePro(v)}
                  trackColor={{ false: colors.surfaceRaised, true: colors.accentGlow }}
                  thumbColor={devSimulatePro ? colors.accent : colors.textMuted}
                  accessibilityLabel={t('settings.devSimulatePro')}
                />
              }
            />
          </Card>
        </>
      ) : null}

      <SectionHeader title={t('settings.data')} />
      <Card>
        <ListItem icon="trash" iconColor="danger" title={t('settings.clearCache')} onPress={clearCache} />
      </Card>

      {/* Footer: who makes the app (src/config/brand.ts) and the way to the legal notice. */}
      <Card>
        <ListItem
          icon="info"
          iconColor="textMuted"
          title={t('about.title')}
          subtitle={COMPANY.name ? t('about.byCompany', { app: BRAND.appName, company: COMPANY.name }) : BRAND.appName}
          showChevron
          onPress={() => navigation.navigate('About')}
        />
      </Card>
    </Screen>
  );
}
