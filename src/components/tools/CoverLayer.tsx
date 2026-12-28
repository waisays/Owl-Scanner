// CoverLayer.tsx - The black boxes on a page of the Redact tool. Dragging draws a new box,
// a tap on a box removes it. Lies exactly over the page picture; positions are shares of the
// page and physical (left / top) in every language, because a page never mirrors.
import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { coverAt, coverFromDrag, type Cover } from '../../services/redact';
import { colors, makeStyles } from '../../theme';
import type { Point } from '../../types/editor';

type Props = {
  covers: Cover[];
  width: number;
  height: number;
  /** false = the finger moves the page instead. */
  active: boolean;
  label: string;
  onChange: (covers: Cover[]) => void;
};

const TAP = 6; // points a finger may wander during a tap

export function CoverLayer(props: Props) {
  const { covers, width, height, active, label } = props;
  const styles = useStyles();
  const [drawing, setDrawing] = useState<Cover | null>(null);
  // PanResponder is created once, so it reads the newest props through this ref.
  const latest = useRef(props);
  latest.current = props;
  const start = useRef<Point>({ x: 0, y: 0 });

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.active,
      onMoveShouldSetPanResponder: () => latest.current.active,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { width: w, height: h } = latest.current;
        start.current = { x: e.nativeEvent.locationX / w, y: e.nativeEvent.locationY / h };
      },
      onPanResponderMove: (_e, g) => setDrawing(drag(g.dx, g.dy)),
      onPanResponderRelease: (_e, g) => {
        setDrawing(null);
        const { covers: current, onChange } = latest.current;
        if (Math.abs(g.dx) < TAP && Math.abs(g.dy) < TAP) {
          const hit = coverAt(current, start.current);
          if (hit >= 0) onChange(current.filter((_, i) => i !== hit));
          return;
        }
        const next = drag(g.dx, g.dy);
        if (next) onChange([...current, next]);
      },
      onPanResponderTerminate: () => setDrawing(null),
    }),
  ).current;

  function drag(dx: number, dy: number): Cover | null {
    const { width: w, height: h } = latest.current;
    return coverFromDrag(start.current, { x: start.current.x + dx / w, y: start.current.y + dy / h });
  }

  const box = (c: Cover) => ({ left: c.x * width, top: c.y * height, width: c.width * width, height: c.height * height });
  return (
    <View {...responder.panHandlers} accessible accessibilityLabel={label} pointerEvents={active ? 'auto' : 'none'} style={StyleSheet.absoluteFill}>
      {/* The boxes take no touches: positions must stay relative to the page. */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {covers.map((c, i) => (
          <View key={i} style={[styles.cover, box(c)]} />
        ))}
        {drawing ? <View style={[styles.cover, styles.drawing, box(drawing)]} /> : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  cover: { position: 'absolute', backgroundColor: colors.redaction, outlineWidth: 1, outlineColor: colors.accent },
  drawing: { opacity: 0.6 },
}));
