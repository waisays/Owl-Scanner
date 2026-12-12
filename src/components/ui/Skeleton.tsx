// Skeleton.tsx - Soft pulsing placeholder blocks shown while data loads for the first
// time, so the layout does not jump. Pure Reanimated, works on web and in Expo Go.
import { useEffect } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { colors, makeStyles, radii, spacing } from '../../theme';

type Props = {
  width?: DimensionValue;
  /** Fixed height, or use aspectRatio (width / height) for image placeholders. */
  height?: number;
  aspectRatio?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({ width = '100%', height, aspectRatio, radius = radii.md, style }: Props) {
  const styles = useStyles();
  const pulse = useSharedValue(0.5);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 800, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [pulse]);
  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <Animated.View style={[styles.block, { width, height, aspectRatio, borderRadius: radius }, animated, style]} />
  );
}

/** Placeholder shaped like a DocumentCard in the grid. */
export function DocumentCardSkeleton({ width }: { width?: DimensionValue }) {
  const styles = useStyles();
  return (
    <View style={[styles.card, width !== undefined ? { width } : styles.flex]}>
      <Skeleton aspectRatio={4 / 5} radius={radii.card} />
      <Skeleton width="80%" height={16} />
      <Skeleton width="50%" height={12} />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  block: { backgroundColor: colors.skeleton },
  card: { gap: spacing.sm },
  flex: { flex: 1 },
}));
