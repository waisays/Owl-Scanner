// EmptyState.tsx - Friendly "nothing here yet" block with the owl and an optional action.
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { spacing, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { OwlLogo } from './OwlLogo';

type Props = {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, body, actionLabel, onAction }: Props) {
  const styles = useStyles();
  return (
    <Animated.View entering={FadeInDown.duration(400)} style={styles.root}>
      <OwlLogo size={88} withBadge />
      <View style={styles.text}>
        <AppText variant="heading" align="center">
          {title}
        </AppText>
        <AppText variant="body" color="textMuted" align="center">
          {body}
        </AppText>
      </View>
      {actionLabel && onAction ? <Button title={actionLabel} onPress={onAction} icon="scanFrame" /> : null}
    </Animated.View>
  );
}

const useStyles = makeStyles(() => ({
  root: { alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.xxxl },
  text: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
}));
