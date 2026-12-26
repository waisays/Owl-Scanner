// SignaturePlacer.tsx - Shows one page with the signature on top; dragging moves it.
// `children` is the page itself (a photo, or the PDF viewer for imported files). Positions are
// physical (left / top), also in right-to-left languages, because a page never mirrors.
import { useRef, useState, type ReactNode } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { clampPlacement, type Placement, type Signature } from '../../services/signature';
import { colors, makeStyles, radii } from '../../theme';
import { SignatureView } from './SignatureView';

type Props = {
  page: { width: number; height: number };
  signature: Signature | null;
  placement: Placement;
  color: string;
  label: string;
  onChange: (placement: Placement) => void;
  children: ReactNode;
};

export function SignaturePlacer(props: Props) {
  const { page, signature, placement, color, label, children } = props;
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const latest = useRef({ ...props, shown: width });
  latest.current = { ...props, shown: width };
  const start = useRef(placement);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = latest.current.placement;
      },
      onPanResponderMove: (_e, g) => {
        const { page: p, signature: s, shown, onChange } = latest.current;
        if (!s || shown === 0) return;
        const shownHeight = (shown * p.height) / p.width;
        onChange(clampPlacement({ ...start.current, x: start.current.x + g.dx / shown, y: start.current.y + g.dy / shownHeight }, s.ratio, p));
      },
    }),
  ).current;

  const height = (width * page.height) / page.width;
  return (
    <View style={[styles.page, { aspectRatio: page.width / page.height }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {children}
      </View>
      {signature && width > 0 ? (
        <View
          {...responder.panHandlers}
          accessible
          accessibilityLabel={label}
          style={[styles.signature, { left: placement.x * width, top: placement.y * height, width: placement.width * width }]}
        >
          <SignatureView signature={signature} width={placement.width * width} color={color} />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  page: { width: '100%', direction: 'ltr', borderRadius: radii.sm, overflow: 'hidden', backgroundColor: colors.inkPaper },
  signature: { position: 'absolute', outlineWidth: 1, outlineColor: colors.accent, outlineStyle: 'dashed' },
}));
