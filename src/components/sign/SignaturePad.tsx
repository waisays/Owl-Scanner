// SignaturePad.tsx - A white field to draw a signature with the finger. The parent keeps the
// strokes (in screen points); lifting the finger adds one stroke.
import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import type { Point } from '../../types/editor';
import { colors, makeStyles, radii } from '../../theme';

type Props = { strokes: Point[][]; onStroke: (stroke: Point[]) => void; label: string };

const asText = (s: Point[]) => (s.length === 1 ? [s[0], { x: s[0].x + 0.1, y: s[0].y }] : s).map((p) => `${p.x},${p.y}`).join(' ');

export function SignaturePad({ strokes, onStroke, label }: Props) {
  const styles = useStyles();
  const [current, setCurrent] = useState<Point[]>([]);
  // PanResponder is created once, so it reads the newest callback and stroke through refs.
  const report = useRef(onStroke);
  report.current = onStroke;
  const draft = useRef<Point[]>([]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        draft.current = [{ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }];
        setCurrent(draft.current);
      },
      onPanResponderMove: (_e, g) => {
        // Touch-down point + movement: right even when the finger leaves the field.
        const start = draft.current[0];
        if (!start) return;
        const last = draft.current[draft.current.length - 1];
        const next = { x: start.x + g.dx, y: start.y + g.dy };
        if (Math.hypot(next.x - last.x, next.y - last.y) < 1.5) return;
        draft.current = [...draft.current, next];
        setCurrent(draft.current);
      },
      onPanResponderRelease: () => {
        if (draft.current.length > 0) report.current(draft.current);
        draft.current = [];
        setCurrent([]);
      },
      onPanResponderTerminate: () => {
        draft.current = [];
        setCurrent([]);
      },
    }),
  ).current;

  return (
    <View style={styles.pad} accessible accessibilityLabel={label} {...responder.panHandlers}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={styles.line} />
        <Svg width="100%" height="100%">
          {[...strokes, current].filter((s) => s.length > 0).map((s, i) => (
            <Polyline key={i} points={asText(s)} fill="none" stroke={colors.inkDark} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  pad: {
    height: 200,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inkPaper, // always paper white, also in the dark theme
    overflow: 'hidden',
  },
  line: { position: 'absolute', left: 24, right: 24, bottom: 48, height: 1, backgroundColor: colors.inkWatermark, opacity: 0.5 },
}));
