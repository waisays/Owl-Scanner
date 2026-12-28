// Icon.tsx - Owl Scanner's own line icon set, drawn with react-native-svg on a 24x24
// grid (2px rounded strokes). Keeping icons in-house keeps the identity original and
// avoids an icon-font dependency.
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { isRtlLanguage } from '../i18n';
import { colors } from '../theme';

const ICONS = {
  home: (
    <>
      <Path d="M4 11 L12 4 L20 11" />
      <Path d="M6 9.5 V20 H18 V9.5" />
      <Path d="M10 20 V14 H14 V20" />
    </>
  ),
  library: (
    <>
      <Path d="M3 7 V18 A2 2 0 0 0 5 20 H19 A2 2 0 0 0 21 18 V9 A2 2 0 0 0 19 7 H12 L10 4.5 H5 A2 2 0 0 0 3 6.5 Z" />
    </>
  ),
  toolbox: (
    <>
      <Rect x={3} y={8} width={18} height={12} rx={2.5} />
      <Path d="M9 8 V5.5 A1.5 1.5 0 0 1 10.5 4 H13.5 A1.5 1.5 0 0 1 15 5.5 V8" />
      <Path d="M3 13 H21" />
      <Path d="M12 12 V14.5" />
    </>
  ),
  profile: (
    <>
      <Circle cx={12} cy={8.5} r={4} />
      <Path d="M4.5 20 C5.5 15.5 8.5 14 12 14 C15.5 14 18.5 15.5 19.5 20" />
    </>
  ),
  settings: (
    <>
      <Circle cx={12} cy={12} r={3} />
      <Path d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.3 5.3 L7 7 M17 17 L18.7 18.7 M5.3 18.7 L7 17 M17 7 L18.7 5.3" />
    </>
  ),
  scanFrame: (
    <>
      <Path d="M4 8 V5.5 A1.5 1.5 0 0 1 5.5 4 H8 M16 4 H18.5 A1.5 1.5 0 0 1 20 5.5 V8 M20 16 V18.5 A1.5 1.5 0 0 1 18.5 20 H16 M8 20 H5.5 A1.5 1.5 0 0 1 4 18.5 V16" />
      <Path d="M7 12 H17" />
    </>
  ),
  plus: <Path d="M12 5 V19 M5 12 H19" />,
  chevron: <Path d="M9 5 L16 12 L9 19" />,
  // The same chevron pointing back (e.g. "move earlier"). Mirrors in RTL like `chevron`.
  chevronBack: <Path d="M15 5 L8 12 L15 19" />,
  image: (
    <>
      <Rect x={3} y={4.5} width={18} height={15} rx={2.5} />
      <Circle cx={8.5} cy={9.5} r={1.8} />
      <Path d="M3.5 17 L9 12 L13 15.5 L16 13 L20.5 17" />
    </>
  ),
  file: (
    <>
      <Path d="M6 3 H14 L19 8 V19.5 A1.5 1.5 0 0 1 17.5 21 H6.5 A1.5 1.5 0 0 1 5 19.5 V4.5 A1.5 1.5 0 0 1 6.5 3 Z" />
      <Path d="M14 3 V8 H19" />
    </>
  ),
  text: <Path d="M5 6 V4.5 H19 V6 M12 4.5 V19.5 M9 19.5 H15" />,
  translate: (
    <>
      <Path d="M3 5.5 H12 M7.5 3.5 V5.5 M5 5.5 C5.8 9 8 11.5 11 13 M10 5.5 C9.3 9 7 12 4 13.5" />
      <Path d="M12.5 20.5 L16.5 11 L20.5 20.5 M14 17 H19" />
    </>
  ),
  merge: (
    <>
      <Rect x={3} y={3} width={8} height={10} rx={1.5} />
      <Rect x={13} y={11} width={8} height={10} rx={1.5} />
      <Path d="M11 8 H15 A2 2 0 0 1 17 10 V11" />
    </>
  ),
  split: (
    <>
      <Rect x={4} y={3} width={16} height={18} rx={2} />
      <Path d="M4 12 H20" strokeDasharray="2 2.5" />
    </>
  ),
  lock: (
    <>
      <Rect x={4.5} y={10.5} width={15} height={10} rx={2.5} />
      <Path d="M8 10.5 V7.5 A4 4 0 0 1 16 7.5 V10.5" />
      <Path d="M12 14.5 V16.5" />
    </>
  ),
  compress: <Path d="M9 3 V9 H3 M15 3 V9 H21 M9 21 V15 H3 M15 21 V15 H21" />,
  word: (
    <>
      <Rect x={3.5} y={3.5} width={17} height={17} rx={3} />
      <Path d="M7 8.5 L9 15.5 L12 10 L15 15.5 L17 8.5" />
    </>
  ),
  sheet: (
    <>
      <Rect x={3.5} y={3.5} width={17} height={17} rx={3} />
      <Path d="M3.5 9.5 H20.5 M3.5 15 H20.5 M10 9.5 V20.5" />
    </>
  ),
  slides: (
    <>
      <Rect x={3} y={4} width={18} height={12} rx={2} />
      <Path d="M12 16 V20 M8.5 20 H15.5" />
    </>
  ),
  qr: (
    <>
      <Rect x={4} y={4} width={6} height={6} rx={1} />
      <Rect x={14} y={4} width={6} height={6} rx={1} />
      <Rect x={4} y={14} width={6} height={6} rx={1} />
      <Path d="M14 14 H16 V16 M20 14 V20 H18 M14 20 H16" />
    </>
  ),
  count: (
    <>
      <Circle cx={7} cy={8} r={2.5} />
      <Circle cx={16.5} cy={7} r={2.5} />
      <Circle cx={9.5} cy={16.5} r={2.5} />
      <Path d="M15 15 H21 M18 12 V18" />
    </>
  ),
  sparkle: (
    <Path d="M12 3 L13.8 9.2 L20 11 L13.8 12.8 L12 19 L10.2 12.8 L4 11 L10.2 9.2 Z" />
  ),
  trash: (
    <>
      <Path d="M4 6.5 H20 M9 6.5 V4.5 H15 V6.5" />
      <Path d="M6 6.5 L7 20 H17 L18 6.5" />
    </>
  ),
  edit: (
    <>
      <Path d="M4 20 L4.8 16 L15.5 5.3 A2.1 2.1 0 0 1 18.7 8.5 L8 19.2 Z" />
      <Path d="M13.5 7.5 L16.5 10.5" />
    </>
  ),
  globe: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M3 12 H21 M12 3 C9 6 9 18 12 21 C15 18 15 6 12 3" />
    </>
  ),
  info: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 11 V16.5 M12 7.5 V8" />
    </>
  ),
  star: (
    <Path d="M12 3.5 L14.6 8.9 L20.5 9.6 L16.1 13.6 L17.3 19.5 L12 16.6 L6.7 19.5 L7.9 13.6 L3.5 9.6 L9.4 8.9 Z" />
  ),
  storage: (
    <>
      <Rect x={4} y={4} width={16} height={7} rx={2} />
      <Rect x={4} y={13} width={16} height={7} rx={2} />
      <Path d="M8 7.5 H8.5 M8 16.5 H8.5" />
    </>
  ),
  vibrate: (
    <>
      <Rect x={8} y={3.5} width={8} height={17} rx={2} />
      <Path d="M4.5 8 V16 M19.5 8 V16" />
    </>
  ),
  check: <Path d="M5 12.5 L10 17.5 L19 7" />,
  close: <Path d="M6 6 L18 18 M18 6 L6 18" />,
  copy: (
    <>
      <Rect x={8.5} y={8.5} width={11} height={12} rx={2} />
      <Path d="M15.5 8.5 V5.5 A2 2 0 0 0 13.5 3.5 H6.5 A2 2 0 0 0 4.5 5.5 V14.5 A2 2 0 0 0 6.5 16.5 H8.5" />
    </>
  ),
  // Open tray with an arrow leaving it: "send this somewhere".
  share: <Path d="M12 3.5 V14.5 M7.5 8 L12 3.5 L16.5 8 M5 12.5 V18.5 A2 2 0 0 0 7 20.5 H17 A2 2 0 0 0 19 18.5 V12.5" />,
  search: (
    <>
      <Circle cx={10.5} cy={10.5} r={6} />
      <Path d="M15 15 L20 20" />
    </>
  ),
  heart: <Path d="M12 20 C6 15.5 3 12.6 3 9 A4.5 4.5 0 0 1 12 6.6 A4.5 4.5 0 0 1 21 9 C21 12.6 18 15.5 12 20 Z" />,
  // Two sliders: "filter / sort options".
  filter: (
    <>
      <Path d="M4 7 H14 M18 7 H20 M4 17 H6 M10 17 H20" />
      <Circle cx={16} cy={7} r={2} />
      <Circle cx={8} cy={17} r={2} />
    </>
  ),
  grid: (
    <>
      <Rect x={4} y={4} width={7} height={7} rx={2} />
      <Rect x={13} y={4} width={7} height={7} rx={2} />
      <Rect x={4} y={13} width={7} height={7} rx={2} />
      <Rect x={13} y={13} width={7} height={7} rx={2} />
    </>
  ),
  list: <Path d="M8 6.5 H20 M8 12 H20 M8 17.5 H20 M4 6.5 H4.01 M4 12 H4.01 M4 17.5 H4.01" />,
  // Three bars of falling length: "order this list".
  sort: <Path d="M4 6.5 H20 M4 12 H15 M4 17.5 H10" />,
  sun: (
    <>
      <Circle cx={12} cy={12} r={4} />
      <Path d="M12 2.5 V4.5 M12 19.5 V21.5 M2.5 12 H4.5 M19.5 12 H21.5 M5.3 5.3 L6.7 6.7 M17.3 17.3 L18.7 18.7 M5.3 18.7 L6.7 17.3 M17.3 6.7 L18.7 5.3" />
    </>
  ),
  moon: <Path d="M20 14.5 A8 8 0 1 1 9.5 4 A6.5 6.5 0 0 0 20 14.5 Z" />,
  // Two overlapping L corners: "crop".
  crop: <Path d="M7 3 V17 H21 M3 7 H17 V21" />,
  // A curved arrow turning right.
  rotate: <Path d="M19 12 A7 7 0 1 1 15.5 5.9 M15.5 2.5 V6.5 H19.5" />,
  // Rotate counter-clockwise: `rotate` drawn mirrored. Physical meaning, never mirrored.
  rotateLeft: <Path d="M5 12 A7 7 0 1 0 8.5 5.9 M8.5 2.5 V6.5 H4.5" />,
  // A hook arrow pointing back.
  print: <Path d="M7 9 V4 H17 V9 M7 17 H5 A1.5 1.5 0 0 1 3.5 15.5 V10.5 A1.5 1.5 0 0 1 5 9 H19 A1.5 1.5 0 0 1 20.5 10.5 V15.5 A1.5 1.5 0 0 1 19 17 H17 M7 14 H17 V20 H7 Z" />,
  undo: <Path d="M9 7 L4.5 11.5 L9 16 M4.5 11.5 H15 A4.5 4.5 0 0 1 15 20.5 H12" />,
  // A lightning bolt: flashlight / torch.
  flash: <Path d="M13 2.5 L5 13.5 H11.5 L10.5 21.5 L19 10 H12.5 Z" />,
  // A clock face: history.
  history: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7 V12 L15.5 14" />
    </>
  ),
  // A paper slip with a torn lower edge.
  receipt: <Path d="M6 3 H18 V21 L16 19.5 L14 21 L12 19.5 L10 21 L8 19.5 L6 21 Z M9 7.5 H15 M9 11 H15 M9 14.5 H12.5" />,
  // A board on two legs with a drawn curve.
  board: <Path d="M3 4 H21 M4.5 4 V15.5 H19.5 V4 M9 15.5 L7 21 M15 15.5 L17 21 M8 11.5 L11 8.5 L13 10.5 L16 7.5" />,
  // A booklet with a globe on the cover.
  passport: (
    <>
      <Rect x={5} y={2.5} width={14} height={19} rx={2.5} />
      <Circle cx={12} cy={10} r={3.5} />
      <Path d="M8.5 10 H15.5 M9.5 17.5 H14.5" />
    </>
  ),
  // A card with a person and two lines.
  contactCard: (
    <>
      <Rect x={2.5} y={5} width={19} height={14} rx={2.5} />
      <Circle cx={8.5} cy={10.5} r={2} />
      <Path d="M5.5 16 A3 3 0 0 1 11.5 16 M14 10 H18.5 M14 14 H18.5" />
    </>
  ),
  // An eraser block lying on the paper line.
  eraser: (
    <>
      <Path d="M8.5 19 L4 14.5 A1.8 1.8 0 0 1 4 12 L12.5 3.5 A1.8 1.8 0 0 1 15 3.5 L20 8.5 A1.8 1.8 0 0 1 20 11 L12 19 Z" />
      <Path d="M8 8 L15.5 15.5 M6 19.5 H20" />
    </>
  ),
  // Lines of text, one of them blacked out.
  redact: (
    <>
      <Path d="M4 5 H20 M4 19 H14" />
      <Path d="M5.5 12 H18.5" strokeWidth={6} />
    </>
  ),
  // Arrows in four directions: "move the page".
  move: <Path d="M12 3 V21 M3 12 H21 M9.5 5.5 L12 3 L14.5 5.5 M9.5 18.5 L12 21 L14.5 18.5 M5.5 9.5 L3 12 L5.5 14.5 M18.5 9.5 L21 12 L18.5 14.5" />,
  // A pen nib on a short stroke.
  pen: <Path d="M4 20 L5 15.5 L15.5 5 A2.1 2.1 0 0 1 18.5 8 L8 18.5 Z M13.5 7 L16.5 10" />,
  // A phone outline: "follow the phone's setting".
  device: (
    <>
      <Rect x={6.5} y={2.5} width={11} height={19} rx={2.5} />
      <Path d="M10.5 18.5 H13.5" />
    </>
  ),
  eye: (
    <>
      <Path d="M2.5 12 C5 7 8.5 5 12 5 C15.5 5 19 7 21.5 12 C19 17 15.5 19 12 19 C8.5 19 5 17 2.5 12 Z" />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  eyeOff: (
    <>
      <Path d="M4.5 8.5 C3.7 9.5 3 10.7 2.5 12 C5 17 8.5 19 12 19 C13.4 19 14.8 18.7 16 18" />
      <Path d="M9 5.5 C10 5.2 11 5 12 5 C15.5 5 19 7 21.5 12 C21 13.1 20.3 14.1 19.6 15" />
      <Path d="M3 3 L21 21" />
    </>
  ),
  mail: (
    <>
      <Rect x={3} y={5} width={18} height={14} rx={2.5} />
      <Path d="M4 7 L12 13 L20 7" />
    </>
  ),
  logout: (
    <>
      <Path d="M14 4 H6.5 A2 2 0 0 0 4.5 6 V18 A2 2 0 0 0 6.5 20 H14" />
      <Path d="M10 12 H20.5" />
      <Path d="M17 8.5 L20.5 12 L17 15.5" />
    </>
  ),
} as const;

export type IconName = keyof typeof ICONS;

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  /** Fill color for closed shapes (e.g. a filled heart). Default: outline only. */
  fill?: string;
  /** Point the other way (e.g. a "previous" chevron). Combines with the RTL mirroring. */
  reverse?: boolean;
};

/**
 * Icons that point "forward" or "back". In Arabic and Urdu they are mirrored so a
 * chevron still points towards the next step (to the left). Symmetric icons and icons
 * with a fixed physical meaning (rotate left/right) are never mirrored.
 */
const DIRECTIONAL: ReadonlySet<IconName> = new Set<IconName>(['chevron', 'chevronBack', 'undo', 'logout']);
const MIRROR = { transform: [{ scaleX: -1 }] };

export function Icon({ name, size = 24, color = colors.text, strokeWidth = 2, fill = 'none', reverse = false }: Props) {
  // Subscribing to i18n makes directional icons flip the moment the language changes.
  const { i18n } = useTranslation();
  const mirrored = (DIRECTIONAL.has(name) && isRtlLanguage(i18n.language)) !== reverse;
  return (
    <Svg
      style={mirrored ? MIRROR : undefined}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </Svg>
  );
}
