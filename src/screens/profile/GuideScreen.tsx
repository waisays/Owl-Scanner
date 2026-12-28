// GuideScreen.tsx - "How it works": every feature, grouped, with numbered steps and a button
// that opens the right place. The search field filters by name, description and steps.
// Content comes from src/config/guide.ts.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import { SearchPill } from '../../components/ui/SearchPill';
import { isSpecialMode } from '../../config/captureModes';
import { buildGuide, type GuideTarget } from '../../config/guide';
import type { RootStackScreenProps } from '../../navigation/types';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { formatNumber } from '../../utils/format';

export function GuideScreen({ navigation }: RootStackScreenProps<'Guide'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const groups = useMemo(() => {
    const all = buildGuide(t);
    const q = query.trim().toLocaleLowerCase();
    if (!q) return all;
    return all
      .map((g) => ({ ...g, items: g.items.filter((i) => [i.title, i.about, ...i.steps].join(' ').toLocaleLowerCase().includes(q)) }))
      .filter((g) => g.items.length > 0);
  }, [query, t]);

  const go = (target: GuideTarget) => {
    if (isSpecialMode(target)) return navigation.navigate('Scan', { mode: target });
    switch (target) {
      case 'scan':
        return navigation.navigate('Scan');
      case 'library':
        return navigation.navigate('Tabs', { screen: 'Library' });
      case 'toolbox':
        return navigation.navigate('Tabs', { screen: 'Toolbox' });
      case 'settings':
        return navigation.navigate('Settings');
      case 'vault':
        return navigation.navigate('Vault');
      case 'trash':
        return navigation.navigate('Trash');
      case 'codes':
        return navigation.navigate('CodeScanner');
      default:
        return navigation.navigate('PdfTool', { tool: target });
    }
  };

  return (
    <Screen edges={['bottom']}>
      <AppText color="textMuted">{t('guide.intro')}</AppText>
      <SearchPill placeholder={t('toolbox.search')} value={query} onChangeText={setQuery} clearLabel={t('library.clearSearch')} />
      {groups.length === 0 ? (
        <AppText color="textMuted" align="center">
          {t('toolbox.noMatch')}
        </AppText>
      ) : null}
      {groups.map((group) => (
        <View key={group.title} style={styles.group}>
          <SectionHeader title={group.title} />
          <Card>
            {group.items.map((item) => {
              const open = openId === item.id;
              return (
                <View key={item.id} style={styles.item}>
                  <PressableScale
                    onPress={() => setOpenId(open ? null : item.id)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    accessibilityLabel={`${item.title}. ${item.about}`}
                    style={styles.head}
                  >
                    <View style={styles.icon}>
                      <Icon name={item.icon} size={20} color={colors.accent} />
                    </View>
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong">{item.title}</AppText>
                      <AppText variant="caption" color="textMuted">
                        {item.about}
                      </AppText>
                    </View>
                    <Icon name={open ? 'close' : 'plus'} size={18} color={colors.textMuted} />
                  </PressableScale>
                  {open ? (
                    <View style={styles.steps}>
                      {item.steps.map((text, i) => (
                        <View key={i} style={styles.step}>
                          <View style={styles.number}>
                            <AppText variant="label" color="onAccent">
                              {formatNumber(i + 1)}
                            </AppText>
                          </View>
                          <AppText style={styles.flex}>{text}</AppText>
                        </View>
                      ))}
                      <Button title={t('guide.tryIt')} variant="secondary" onPress={() => go(item.open)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
        </View>
      ))}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  group: { gap: spacing.sm },
  item: { paddingVertical: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  steps: { gap: spacing.md, paddingTop: spacing.md },
  step: { flexDirection: 'row', gap: spacing.md },
  number: {
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
