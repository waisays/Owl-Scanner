// MarkupOverlay.tsx - Shows the page markup (pen and eraser strokes, text, watermark)
// over the preview with react-native-svg, and captures finger input:
//   - pen / eraser: a drag draws a stroke, handed to `onStroke` when the finger lifts
//   - fill: like the eraser, but shown see-through: marks what smart erase will remove
//   - text: a tap reports the tapped point to `onTap` (the screen then asks for the text)
// Everything is stored in IMAGE pixels; the SVG viewBox maps them onto the preview, so
// the preview matches what imageEditor.drawMarkup later burns into the full-size page.
// The parent must render this inside a box exactly the size of the drawn image.
import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, G, Polyline, Text as SvgText } from 'react-native-svg';
import { WATERMARK_ANGLE, WATERMARK_OPACITY, watermarkFontSize } from '../../services/imageEditor';
import { colors } from '../../theme';
import type { InkColor, Markup, Point, Stroke } from '../../types/editor';
import { createId } from '../../utils/ids';

export type MarkTool = 'pen' | 'eraser' | 'text' | 'fill';

type Props = {
  markup: Markup;
  imageWidth: number;
  imageHeight: number;
  scale: number;
  tool: MarkTool;
  ink: InkColor;
  /** Thickness for the fill brush, in image pixels. */
  fillWidth?: number;
  onStroke: (stroke: Stroke) => void;
  onTap?: (point: Point) => void;
};

const TAP_SLOP = 8; // points of movement still counted as a tap

/** Stroke widths relative to the page so they look the same on any resolution. */
export const penWidth = (imageWidth: number) => Math.max(2, Math.round(imageWidth * 0.004));
export const eraserWidth = (imageWidth: number) => Math.max(8, Math.round(imageWidth * 0.03));
/** Brush sizes of smart erase. */
export const FILL_SIZES = { small: 0.015, medium: 0.035, large: 0.08 } as const;
export const textSize = (imageWidth: number) => Math.max(16, Math.round(imageWidth * 0.035));

const toPoints = (points: Point[]) => points.map((p) => `${p.x},${p.y}`).join(' ');

function StrokeShape({ stroke }: { stroke: Stroke }) {
  const color = colors[stroke.color];
  const opacity = stroke.tool === 'fill' ? 0.5 : 1;
  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    return <Circle cx={p.x} cy={p.y} r={stroke.width / 2} fill={color} opacity={opacity} />;
  }
  return (
    <Polyline
      points={toPoints(stroke.points)}
      fill="none"
      stroke={color}
      opacity={opacity}
      strokeWidth={stroke.width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** Repeated diagonal watermark text; text width is estimated for the preview only. */
function WatermarkPreview({ text, width, height }: { text: string; width: number; height: number }) {
  const size = watermarkFontSize(width, height);
  const diagonal = Math.hypot(width, height);
  const stepY = size * 4;
  const stepX = text.length * size * 0.6 + size * 2;
  const items: { x: number; y: number }[] = [];
  for (let y = height / 2 - diagonal / 2; y < height / 2 + diagonal / 2; y += stepY) {
    for (let x = width / 2 - diagonal / 2; x < width / 2 + diagonal / 2; x += stepX) items.push({ x, y });
  }
  return (
    <G opacity={WATERMARK_OPACITY} transform={`rotate(${WATERMARK_ANGLE} ${width / 2} ${height / 2})`}>
      {items.map((p, i) => (
        <SvgText key={i} x={p.x} y={p.y} fontSize={size} fontWeight="bold" fill={colors.inkWatermark}>
          {text}
        </SvgText>
      ))}
    </G>
  );
}

export function MarkupOverlay(props: Props) {
  const { markup, imageWidth, imageHeight } = props;
  const [current, setCurrent] = useState<Stroke | null>(null);

  // PanResponder is created once, so it reads the newest props and stroke through refs.
  const latest = useRef(props);
  latest.current = props;
  const draft = useRef<Stroke | null>(null);
  const start = useRef<Point>({ x: 0, y: 0 });

  const toImage = (e: GestureResponderEvent): Point => {
    const { scale } = latest.current;
    return { x: e.nativeEvent.locationX / scale, y: e.nativeEvent.locationY / scale };
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { tool, ink, imageWidth: w, fillWidth } = latest.current;
        start.current = toImage(e);
        if (tool === 'text') return;
        draft.current = {
          id: createId(),
          tool,
          color: tool === 'eraser' ? 'inkPaper' : tool === 'fill' ? 'accent' : ink,
          width: tool === 'eraser' ? eraserWidth(w) : tool === 'fill' ? (fillWidth ?? eraserWidth(w)) : penWidth(w),
          points: [start.current],
        };
        setCurrent(draft.current);
      },
      onPanResponderMove: (_e, g) => {
        const stroke = draft.current;
        if (!stroke) return;
        const { scale } = latest.current;
        // Position = touch-down point + total movement. This stays correct even when
        // the touch target changes during the drag (locationX would not).
        const next = { x: start.current.x + g.dx / scale, y: start.current.y + g.dy / scale };
        const last = stroke.points[stroke.points.length - 1];
        if (Math.hypot(next.x - last.x, next.y - last.y) < stroke.width / 3) return; // skip tiny steps
        draft.current = { ...stroke, points: [...stroke.points, next] };
        setCurrent(draft.current);
      },
      onPanResponderRelease: (_e, g) => {
        const { tool, onStroke, onTap } = latest.current;
        if (tool === 'text') {
          if (Math.abs(g.dx) < TAP_SLOP && Math.abs(g.dy) < TAP_SLOP) onTap?.(start.current);
          return;
        }
        if (draft.current) onStroke(draft.current);
        draft.current = null;
        setCurrent(null);
      },
      onPanResponderTerminate: () => {
        draft.current = null;
        setCurrent(null);
      },
    }),
  ).current;

  return (
    <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox={`0 0 ${imageWidth} ${imageHeight}`} preserveAspectRatio="none">
          {/* Same order as drawMarkup: strokes, text, then the watermark on top. */}
          {markup.strokes.map((s) => (
            <StrokeShape key={s.id} stroke={s} />
          ))}
          {current ? <StrokeShape stroke={current} /> : null}
          {markup.texts.map((m) => (
            <SvgText key={m.id} x={m.x} y={m.y} fontSize={m.size} fontWeight="bold" fill={colors[m.color]}>
              {m.text}
            </SvgText>
          ))}
          {markup.watermark ? (
            <WatermarkPreview text={markup.watermark} width={imageWidth} height={imageHeight} />
          ) : null}
        </Svg>
      </View>
    </View>
  );
}
