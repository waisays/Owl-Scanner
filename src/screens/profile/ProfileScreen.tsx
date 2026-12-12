// ProfileScreen.tsx - Profile tab: local guest identity, Owl Pro teaser, links to
// settings, storage usage of the library folder and app version.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Card } from '../../components/Card';
import { ListItem } from '../../components/ListItem';
import { OwlLogo } from '../../components/OwlLogo';
import { Screen } from '../../components/Screen';
import { isLanguage } from '../../i18n';
import type { TabScreenProps } from '../../navigation/types';
import { spacing, makeStyles } from '../../theme';
import { logError } from '../../utils/errors';
import { directorySize, formatBytes, libraryDir } from '../../utils/paths';

export function ProfileScreen({ navigation }: TabScreenProps<'Profile'>) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const [storage, setStorage] = useState<string>('…');
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const languageCode = isLanguage(i18n.language) ? i18n.language : 'en';

  useFocusEffect(
    useCallback(() => {
      try {
        setStorage(formatBytes(directorySize(libraryDir())));
      } catch (e) {
        logError('profile.storage', e);
        setStorage('–');
      }
    }, []),
  );

  return (
    <Screen title={t('profile.title')}>
      <Animated.View entering={FadeInDown.duration(350)}>
        <Card style={styles.identity}>
          <OwlLogo size={64} withBadge />
          <View style={styles.identityText}>
            <AppText variant="heading">{t('profile.guest')}</AppText>
            <AppText variant="caption" color="textMuted">
              {t('profile.guestHint')}
            </AppText>
          </View>
        </Card>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(60).duration(350)}>
        <Card glow>
          <ListItem icon="star" title={t('profile.pro')} subtitle={t('profile.proHint')} />
        </Card>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(350)}>
        <Card>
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
            subtitle={t(`languages.${languageCode}`)}
            showChevron
            onPress={() => navigation.navigate('Settings')}
          />
          <ListItem icon="storage" iconColor="secondary" title={t('profile.storage')} subtitle={storage} />
          <ListItem
            icon="info"
            iconColor="textMuted"
            title={t('profile.about')}
            subtitle={t('profile.version', { version })}
          />
        </Card>
      </Animated.View>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  identityText: { flex: 1, gap: spacing.xs },
}));
