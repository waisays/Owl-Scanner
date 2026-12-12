// Screen.tsx - Page wrapper: navy background, safe-area padding, optional scrolling and
// a big title header. Every screen starts with this.
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors, spacing, makeStyles } from '../theme';
import { AppText } from './AppText';

type Props = {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  /** Element shown at the end of the title row (e.g. an action button). */
  headerRight?: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: Edge[];
};

// Space so content can scroll clear of the floating tab bar.
export const TAB_BAR_CLEARANCE = 120;

export function Screen({
  children,
  title,
  subtitle,
  headerRight,
  scroll = true,
  refreshing = false,
  onRefresh,
  edges = ['top'],
}: Props) {
  const styles = useStyles();
  const header = title ? (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <AppText variant="title">{title}</AppText>
        {subtitle ? (
          <AppText variant="body" color="textMuted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {headerRight}
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.root} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.accent}
                colors={[colors.accent]}
                progressBackgroundColor={colors.surface}
              />
            ) : undefined
          }
        >
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill]}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: TAB_BAR_CLEARANCE,
    gap: spacing.lg,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerText: { flex: 1, gap: spacing.xs },
}));
