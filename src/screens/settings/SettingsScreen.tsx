// SettingsScreen.tsx - Language (en / de / ur), haptic feedback and clearing temporary
// files. Language changes apply instantly; switching between LTR and RTL asks for an
// app restart because React Native fixes the layout direction at startup.
import { Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { ListItem } from '../../components/ListItem';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import { changeLanguage, SUPPORTED_LANGUAGES, type Language } from '../../i18n';
import { successFeedback } from '../../services/haptics';
import { useSettingsStore } from '../../store/settingsStore';
import { showToast } from '../../store/toastStore';
import { colors } from '../../theme';
import { logError, userMessage } from '../../utils/errors';
import { clearTempDir } from '../../utils/paths';

export function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = useSettingsStore((s) => s.setHapticsEnabled);

  const selectLanguage = async (lang: Language) => {
    if (lang === i18n.language) return;
    try {
      setLanguage(lang);
      const needsRestart = await changeLanguage(lang);
      successFeedback();
      showToast(needsRestart ? t('settings.restartForDirection') : t('settings.languageChanged'), 'success');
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
      <SectionHeader title={t('settings.language')} />
      <Card>
        {SUPPORTED_LANGUAGES.map((lang) => (
          <ListItem
            key={lang}
            icon="globe"
            iconColor={lang === i18n.language ? 'accent' : 'textFaint'}
            title={t(`languages.${lang}`)}
            onPress={() => void selectLanguage(lang)}
            trailing={
              lang === i18n.language ? <Icon name="check" size={20} color={colors.accent} /> : <View />
            }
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
      </Card>

      <SectionHeader title={t('settings.data')} />
      <Card>
        <ListItem icon="trash" iconColor="danger" title={t('settings.clearCache')} onPress={clearCache} />
      </Card>
    </Screen>
  );
}
