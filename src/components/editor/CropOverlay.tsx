// CropOverlay.tsx - Four draggable corner handles over the page preview, joined by an
// amber outline. Corners are kept in IMAGE pixels; `scale` converts to screen points
// (screen = image * scale). Each corner moves freely, so a tilted page can be framed
// and straightened (perspective crop), not just cut to a rectangle.
// The parent must render this inside a box exactly the size of the drawn image.
import { useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { colors, makeStyles } from '../../theme';
import type { Point, Quad } from '../../types/editor';

const HANDLE = 40; // touch target size in points
const DOT = 18;

type Props = {
  quad: Quad;
  imageWidth: number;
  imageHeight: number;
  scale: number;
  onChange: (quad: Quad) => void;
};

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

export function CropOverlay({ quad, imageWidth, imageHeight, scale, onChange }: Props) {
  const points = quad.map((p) => `${p.x},${p.y}`).join(' ');

  const moveCorner = (index: number, point: Point) => {
    const next = [...quad] as Quad;
    next[index] = point;
    onChange(next);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox={`0 0 ${imageWidth} ${imageHeight}`} preserveAspectRatio="none">
          <Polygon
            points={points}
            fill={colors.accentSoft}
            stroke={colors.accent}
            strokeWidth={2 / scale}
            strokeLinejoin="round"
          />
        </Svg>
      </View>
      {quad.map((p, i) => (
        <CornerHandle
          key={i}
          index={i}
          point={p}
          scale={scale}
          maxX={imageWidth}
          maxY={imageHeight}
          onMove={moveCorner}
        />
      ))}
    </View>
  );
}

type HandleProps = {
  index: number;
  point: Point;
  scale: number;
  maxX: number;
  maxY: number;
  onMove: (index: number, point: Point) => void;
};

function CornerHandle(props: HandleProps) {
  const styles = useStyles();
  // PanResponder is created once, so it reads the newest props through this ref.
  const latest = useRef(props);
  latest.current = props;
  const start = useRef<Point>(props.point);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = latest.current.point;
      },
      onPanResponderMove: (_e, g) => {
        const { index, scale, maxX, maxY, onMove } = latest.current;
        onMove(index, {
          x: clamp(start.current.x + g.dx / scale, 0, maxX),
          y: clamp(start.current.y + g.dy / scale, 0, maxY),
        });
      },
    }),
  ).current;

  return (
    <View
      {...responder.panHandlers}
      hitSlop={8}
      style={[
        styles.handle,
        { left: props.point.x * props.scale - HANDLE / 2, top: props.point.y * props.scale - HANDLE / 2 },
      ]}
    >
      <View style={styles.dot} />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  handle: {
    position: 'absolute',
    width: HANDLE,
    height: HANDLE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: colors.accent,
    borderWidth: 3,
    borderColor: colors.background,
  },
}));
