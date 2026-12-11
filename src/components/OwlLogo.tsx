// OwlLogo.tsx - The original Owl Scanner mascot drawn with react-native-svg.
// A round night owl with ear tufts, two big amber-ringed eyes and a small scan frame
// on the belly. The same geometry is used by scripts/generate-icons.mjs for app icons;
// keep both in sync when changing the shape.
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

type Props = {
  size?: number;
  /** Draw the round navy badge behind the owl (used for splash / large headers). */
  withBadge?: boolean;
};

export function OwlLogo({ size = 96, withBadge = false }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" accessibilityRole="image">
      {withBadge && <Circle cx={60} cy={60} r={58} fill={colors.surfaceRaised} />}
      <G>
        {/* Body with two ear tufts */}
        <Path
          d="M22 52 L18 14 L44 31 Q60 25 76 31 L102 14 L98 52 Q104 102 60 108 Q16 102 22 52 Z"
          fill={colors.owlBody}
        />
        {/* Wings */}
        <Path d="M24 62 Q14 84 32 100 Q30 80 34 66 Z" fill={colors.owlBodyDark} />
        <Path d="M96 62 Q106 84 88 100 Q90 80 86 66 Z" fill={colors.owlBodyDark} />
        {/* Belly */}
        <Ellipse cx={60} cy={86} rx={23} ry={18} fill={colors.owlBelly} />
        {/* Scan frame corners on the belly: the "scanner" hint */}
        <Path
          d="M48 80 V76 H52 M68 76 H72 V80 M72 92 V96 H68 M52 96 H48 V92"
          stroke={colors.secondary}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <Rect x={52} y={85} width={16} height={2.4} rx={1.2} fill={colors.secondary} />
        {/* Eyes: amber rings, navy irises, white sparkle */}
        <Circle cx={42} cy={54} r={17} fill={colors.owlEyeRing} />
        <Circle cx={78} cy={54} r={17} fill={colors.owlEyeRing} />
        <Circle cx={42} cy={54} r={11.5} fill={colors.owlPupil} />
        <Circle cx={78} cy={54} r={11.5} fill={colors.owlPupil} />
        <Circle cx={46} cy={50} r={3.6} fill={colors.white} />
        <Circle cx={82} cy={50} r={3.6} fill={colors.white} />
        {/* Beak */}
        <Path d="M54 66 H66 L60 75 Z" fill={colors.owlBeak} />
      </G>
    </Svg>
  );
}
