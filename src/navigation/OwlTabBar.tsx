// OwlTabBar.tsx - Custom floating tab bar: Home, Library, [owl-eye Scan], Toolbox, Profile.
// The center button is not a tab; it opens the Scan screen in the root stack.
// The active tab sits on a soft amber pill. Row layout mirrors automatically in RTL.
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { AppText } from '../components/AppText';
import { Icon, type IconName } from '../components/Icon';
import { OwlEyeScanButton } from '../components/OwlEyeScanButton';
import { PressableScale } from '../components/PressableScale';
import { colors, radii, shadows, spacing, makeStyles } from '../theme';
import type { TabParamList } from './types';

const TAB_ICONS: Record<keyof TabParamList, IconName> = {
  Home: 'home',
  Library: 'library',
  Toolbox: 'toolbox',
  Profile: 'profile',
};

const TAB_LABELS = {
  Home: 'tabs.home',
  Library: 'tabs.library',
  Toolbox: 'tabs.toolbox',
  Profile: 'tabs.profile',
} as const;

const isTabName = (name: string): name is keyof TabParamList => name in TAB_ICONS;

function TabButton({
  name,
  focused,
  onPress,
}: {
  name: keyof TabParamList;
  focused: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const pillStyle = useAnimatedStyle(() => ({
    opacity: withSpring(focused ? 1 : 0),
    transform: [{ scaleX: withSpring(focused ? 1 : 0.4) }],
  }));
  const color = focused ? colors.accentText : colors.textFaint;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      style={styles.tab}
      pressedScale={0.9}
    >
      <View style={styles.iconSlot}>
        <Animated.View style={[styles.pill, pillStyle]} />
        <Icon name={TAB_ICONS[name]} size={24} color={focused ? colors.accent : colors.textFaint} />
      </View>
      {/* The floating bar has a fixed height, so its labels scale only a little. */}
      <AppText variant="label" style={{ color }} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {t(TAB_LABELS[name])}
      </AppText>
    </PressableScale>
  );
}

export function OwlTabBar({ state, navigation, insets }: BottomTabBarProps) {
  const styles = useStyles();
  const { t } = useTranslation();

  const renderTab = (index: number) => {
    const route = state.routes[index];
    if (!route || !isTabName(route.name)) return null;
    const focused = state.index === index;
    const onPress = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
    };
    return <TabButton key={route.key} name={route.name} focused={focused} onPress={onPress} />;
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
    >
      <View style={styles.bar}>
        {renderTab(0)}
        {renderTab(1)}
        <View style={styles.centerSlot} />
        {renderTab(2)}
        {renderTab(3)}
      </View>
      {/* The owl eye floats above the bar, centered. */}
      <View pointerEvents="box-none" style={[styles.center, { bottom: Math.max(insets.bottom, spacing.md) + 22 }]}>
        <OwlEyeScanButton
          accessibilityLabel={t('tabs.scan')}
          onPress={() => navigation.getParent()?.navigate('Scan')}
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  container: {
    position: 'absolute',
    start: 0,
    end: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    ...shadows.soft,
  },
  tab: { flex: 1, alignItems: 'center', gap: spacing.xxs, paddingVertical: spacing.xs },
  centerSlot: { width: 76 },
  center: { position: 'absolute', start: 0, end: 0, alignItems: 'center' },
  iconSlot: { width: 56, height: 32, alignItems: 'center', justifyContent: 'center' },
  pill: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
  },
}));
