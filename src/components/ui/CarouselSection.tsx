// CarouselSection.tsx - A titled, horizontally scrolling row of cards with an optional
// "See all" link. The row bleeds to the screen edges like a shelf.
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { makeStyles, spacing } from '../../theme';
import { AppText } from '../AppText';
import { PressableScale } from '../PressableScale';

type Props = {
  title: string;
  seeAllLabel?: string;
  onSeeAll?: () => void;
  children: ReactNode;
  delay?: number;
};

export function CarouselSection({ title, seeAllLabel, onSeeAll, children, delay = 0 }: Props) {
  const styles = useStyles();
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(350)} style={styles.root}>
      <View style={styles.header}>
        <AppText variant="heading" style={styles.title} accessibilityRole="header">
          {title}
        </AppText>
        {seeAllLabel && onSeeAll ? (
          <PressableScale onPress={onSeeAll} hitSlop={8}>
            <AppText variant="bodyStrong" color="accent">
              {seeAllLabel}
            </AppText>
          </PressableScale>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.row}
      >
        {children}
      </ScrollView>
    </Animated.View>
  );
}

const useStyles = makeStyles(() => ({
  root: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1 },
  scroll: { marginHorizontal: -spacing.xl },
  // Bottom padding leaves room for card shadows.
  row: { gap: spacing.lg, paddingHorizontal: spacing.xl, paddingBottom: spacing.sm },
}));
