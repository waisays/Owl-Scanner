// SignatureView.tsx - Draws a saved signature (or the one being drawn) with react-native-svg.
import Svg, { Polyline } from 'react-native-svg';
import { SIGNATURE_LINE, type Signature } from '../../services/signature';

export function SignatureView({ signature, width, color }: { signature: Signature; width: number; color: string }) {
  const pad = SIGNATURE_LINE;
  return (
    <Svg
      width={width}
      height={width * signature.ratio}
      viewBox={`${-pad} ${-pad} ${1 + pad * 2} ${signature.ratio + pad * 2}`}
      preserveAspectRatio="none"
    >
      {signature.strokes.map((s, i) => (
        <Polyline
          key={i}
          points={(s.length === 1 ? [s[0], { x: s[0].x + 0.001, y: s[0].y }] : s).map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={color}
          strokeWidth={SIGNATURE_LINE}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}
