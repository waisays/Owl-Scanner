// SectionHeader.tsx - Small uppercase label above a group, with an optional action link.
import { View } from 'react-native';
import { spacing, makeStyles } from '../theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

type Props = { title: string; actionLabel?: string; onAction?: () => void };

export function SectionHeader({ title, actionLabel, onAction }: Props) {
  const styles = useStyles();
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

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  title: { flex: 1 },
}));
