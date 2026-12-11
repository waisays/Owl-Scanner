// SectionHeader.tsx - Small uppercase label above a group, with an optional action link.
import { StyleSheet, View } from 'react-native';
import { spacing } from '../theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

type Props = { title: string; actionLabel?: string; onAction?: () => void };

export function SectionHeader({ title, actionLabel, onAction }: Props) {
  return (
    <View style={styles.row}>
      <AppText variant="label" color="textMuted" style={styles.title}>
        {title.toUpperCase()}
      </AppText>
      {actionLabel && onAction ? (
        <PressableScale onPress={onAction} hitSlop={8}>
          <AppText variant="caption" color="accent">
            {actionLabel}
          </AppText>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  title: { flex: 1 },
});
