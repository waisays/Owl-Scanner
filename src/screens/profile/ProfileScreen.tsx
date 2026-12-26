// ProfileScreen.tsx - Profile tab: the signed-in account (tap: Account screen) with library stats, the
// Owl Pro card (price and limit from src/config/plans.ts, opens the paywall), a quick
// night-owl (dark mode) switch, settings and language links, storage use and version.
import { useCallback, useState } from 'react';
import { Switch, View } from 'react-native';
import Constants from 'expo-constants';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { ListItem } from '../../components/ListItem';
import { OwlLogo } from '../../components/OwlLogo';
import { Screen } from '../../components/Screen';
import { FREE_DAILY_TASKS, formatProPrice, PRO_PLAN_NAME } from '../../config/plans';
import { useThemeName } from '../../hooks/useThemeName';
import { currentLanguage, languageName } from '../../i18n';
import type { TabScreenProps } from '../../navigation/types';
import { tapFeedback } from '../../services/haptics';
import { useAuthStore } from '../../store/authStore';
import { useLibraryStore } from '../../store/libraryStore';
import { useSettingsStore } from '../../store/settingsStore';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { logError } from '../../utils/errors';
import { isWeb } from '../../utils/runtime';
import { formatBytes, formatNumber } from '../../utils/format';
import { directorySize, libraryDir } from '../../utils/paths';

export function ProfileScreen({ navigation }: TabScreenProps<'Profile'>) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const stats = useLibraryStore((s) => s.stats);
  const user = useAuthStore((s) => s.session?.user);
  const setThemeMode = useSettingsStore((s) => s.setThemeMode);
  const isDark = useThemeName() === 'dark';
  const [storage, setStorage] = useState<string>('…');
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const savedLanguage = useSettingsStore((s) => s.language);
  const price = formatProPrice(i18n.language);

  useFocusEffect(
    useCallback(() => {
      void useLibraryStore.getState().refresh();
      if (isWeb) {
        setStorage('–'); // the browser preview keeps no files
        return;
      }
      try {
        setStorage(formatBytes(directorySize(libraryDir())));
      } catch (e) {
        logError('profile.storage', e);
        setStorage('–');
      }
    }, []),
  );

  const statItems = [
    { label: t('profile.statDocuments'), value: formatNumber(stats.documents) },
    { label: t('profile.statPages'), value: formatNumber(stats.pages) },
    { label: t('profile.statFolders'), value: formatNumber(stats.folders) },
  ];

  return (
    <Screen title={t('profile.title')}>
      <Animated.View entering={FadeInDown.duration(350)}>
        <Card onPress={() => navigation.navigate('Account')} accessibilityLabel={t('account.title')}>
          <View style={styles.identity}>
            <OwlLogo size={64} withBadge />
            <View style={styles.flex}>
              <AppText variant="heading">{user?.name || user?.email || t('account.title')}</AppText>
              <AppText variant="caption" color="textMuted">
                {user?.plan === 'pro' ? PRO_PLAN_NAME : t('profile.freePlan', { count: FREE_DAILY_TASKS })}
              </AppText>
            </View>
          </View>
          <View style={styles.stats}>
            {statItems.map((item) => (
              <View key={item.label} style={styles.stat} accessible accessibilityLabel={`${item.value} ${item.label}`}>
                <AppText variant="heading" color="accent">
                  {item.value}
                </AppText>
                <AppText variant="label" color="textMuted">
                  {item.label}
                </AppText>
              </View>
            ))}
          </View>
          <AppText variant="caption" color="textFaint">
            {t('account.localHint')}
          </AppText>
        </Card>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(60).duration(350)}>
        <Card glow>
          <View style={styles.proRow}>
            <View style={styles.proIcon}>
              <Icon name="star" size={24} color={colors.onAccent} fill={colors.onAccent} />
            </View>
            <View style={styles.flex}>
              <AppText variant="subheading">{PRO_PLAN_NAME}</AppText>
              <AppText variant="caption" color="textMuted">
                {t('profile.proHint', { price })}
              </AppText>
            </View>
          </View>
          <Button title={t('profile.seePro')} icon="star" onPress={() => navigation.navigate('Paywall')} />
        </Card>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(350)}>
        <Card>
          <ListItem
            icon="moon"
            iconColor="accent"
            title={t('profile.darkMode')}
            trailing={
              <Switch
                value={isDark}
                onValueChange={(dark) => {
                  tapFeedback();
                  setThemeMode(dark ? 'dark' : 'light');
                }}
                trackColor={{ false: colors.surfaceRaised, true: colors.accentGlow }}
                thumbColor={isDark ? colors.accent : colors.textMuted}
                accessibilityLabel={t('profile.darkMode')}
              />
            }
          />
          <ListItem
            icon="info"
            iconColor="accent"
            title={t('guide.title')}
            subtitle={t('guide.hint')}
            showChevron
            onPress={() => navigation.navigate('Guide')}
          />
          <ListItem
            icon="settings"
            title={t('profile.settings')}
            showChevron
            onPress={() => navigation.navigate('Settings')}
          />
          <ListItem
            icon="globe"
            iconColor="secondary"
            title={t('profile.language')}
            subtitle={savedLanguage === null ? `${t('settings.languageAuto')} · ${languageName(currentLanguage())}` : languageName(savedLanguage)}
            showChevron
            onPress={() => navigation.navigate('Settings')}
          />
          <ListItem
            icon="lock"
            iconColor="accent"
            title={t('vault.title')}
            subtitle={t('vault.profileHint')}
            showChevron
            onPress={() => navigation.navigate('Vault')}
          />
          <ListItem
            icon="trash"
            iconColor="textMuted"
            title={t('trash.title')}
            showChevron
            onPress={() => navigation.navigate('Trash')}
          />
          <ListItem icon="storage" iconColor="secondary" title={t('profile.storage')} subtitle={storage} />
          <ListItem
            icon="info"
            iconColor="textMuted"
            title={t('profile.about')}
            subtitle={t('profile.version', { version })}
            showChevron
            onPress={() => navigation.navigate('About')}
          />
        </Card>
      </Animated.View>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  flex: { flex: 1, gap: spacing.xxs },
  stats: {
    flexDirection: 'row',
    marginVertical: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
  },
  stat: { flex: 1, alignItems: 'center', gap: spacing.xxs },
  proRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  proIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
