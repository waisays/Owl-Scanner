// OwlEyeScanButton.tsx - The floating center button of the tab bar: a big amber owl eye
// with a pulsing halo. The pupil drifts slowly side to side as if the owl is watching,
// and the eye "blinks" (squashes) when pressed.
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { strongFeedback } from '../services/haptics';
import { colors, shadows, makeStyles } from '../theme';
import { PressableScale } from './PressableScale';

const SIZE = 68;

type Props = { onPress: () => void; accessibilityLabel: string };

export function OwlEyeScanButton({ onPress, accessibilityLabel }: Props) {
  const styles = useStyles();
  const halo = useSharedValue(0);
  const look = useSharedValue(0);
  const blink = useSharedValue(1);

  useEffect(() => {
    // Halo breathes forever; pupil glances left and right.
    halo.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }), -1, true);
    look.value = withRepeat(
      withSequence(
        withTiming(-4, { duration: 1400, easing: Easing.inOut(Easing.quad) }),
        withTiming(4, { duration: 1400, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );
  }, [halo, look]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.25 + halo.value * 0.35,
    transform: [{ scale: 1 + halo.value * 0.18 }],
  }));
  const pupilStyle = useAnimatedStyle(() => ({ transform: [{ translateX: look.value }] }));
  const eyeStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.value }] }));

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <Animated.View style={[styles.halo, haloStyle]} pointerEvents="none" />
      <PressableScale
        onPress={() => {
          strongFeedback();
          blink.value = withSequence(withTiming(0.15, { duration: 90 }), withSpring(1));
          onPress();
        }}
        haptic={false}
        pressedScale={0.92}
        accessibilityLabel={accessibilityLabel}
        style={styles.button}
      >
        <Animated.View style={[styles.eye, eyeStyle]}>
          <Animated.View style={pupilStyle}>
            <Svg width={34} height={34} viewBox="0 0 34 34">
              <Circle cx={17} cy={17} r={15} fill={colors.owlPupil} />
              {/* Scan corners inside the pupil */}
              <Path
                d="M9 13 V10 H12 M22 10 H25 V13 M25 21 V24 H22 M12 24 H9 V21"
                stroke={colors.secondary}
                strokeWidth={2}
                strokeLinecap="round"
                fill="none"
              />
              <Circle cx={21} cy={13} r={3} fill={colors.white} />
            </Svg>
          </Animated.View>
        </Animated.View>
      </PressableScale>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  wrap: { width: SIZE + 24, height: SIZE + 24, alignItems: 'center', justifyContent: 'center' },
  halo: {
    position: 'absolute',
    width: SIZE + 16,
    height: SIZE + 16,
    borderRadius: (SIZE + 16) / 2,
    backgroundColor: colors.accentGlow,
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.accent,
    borderWidth: 4,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.glow,
  },
  eye: { alignItems: 'center', justifyContent: 'center' },
}));
