// EmptyState.tsx - Friendly "nothing here yet" block with the owl and an optional action.
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors, makeStyles, radii, shadows, spacing } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import type { IconName } from './Icon';
import { OwlLogo } from './OwlLogo';

type Props = {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Icon of the action button (default: the scan frame). */
  actionIcon?: IconName;
};

export function EmptyState({ title, body, actionLabel, onAction, actionIcon = 'scanFrame' }: Props) {
  const styles = useStyles();
  return (
    <Animated.View entering={FadeInDown.duration(400)} style={styles.root}>
      <View style={styles.halo}>
        <OwlLogo size={88} withBadge />
      </View>
      <View style={styles.text}>
        <AppText variant="heading" align="center">
          {title}
        </AppText>
        <AppText variant="body" color="textMuted" align="center">
          {body}
        </AppText>
      </View>
      {actionLabel && onAction ? <Button title={actionLabel} onPress={onAction} icon={actionIcon} /> : null}
    </Animated.View>
  );
}

const useStyles = makeStyles(() => ({
  root: { alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.xxxl },
  text: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, maxWidth: 420 },
  halo: { borderRadius: radii.pill, backgroundColor: colors.accentSoft, padding: spacing.md, ...shadows.soft },
}));
