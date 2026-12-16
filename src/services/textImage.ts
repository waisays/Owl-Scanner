// textImage.ts - Renders a line of text to a transparent PNG with Skia's paragraph engine,
// which shapes every script with the phone's own fonts (Urdu, Arabic, Hindi, Chinese ...).
// Used by the PDF text stamp when the text cannot be written with the PDF's built-in
// Latin font (pdf-lib standard fonts only cover Western European letters).
import { FontWeight, ImageFormat, Skia } from '@shopify/react-native-skia';
import { AppError } from '../utils/errors';

export type TextImage = { png: Uint8Array; width: number; height: number };

/**
 * One line of `text` at `fontSize` pixels in `color` (#RRGGBB), bold, on transparent
 * background. Width and height are the PNG's pixel size.
 */
export function renderTextPng(text: string, fontSize: number, color: string): TextImage {
  const builder = Skia.ParagraphBuilder.Make();
  builder.pushStyle({ color: Skia.Color(color), fontSize, fontStyle: { weight: FontWeight.Bold } });
  builder.addText(text);
  const paragraph = builder.build();
  paragraph.layout(100000); // one line: never wrap
  const pad = Math.ceil(fontSize * 0.2);
  const width = Math.max(1, Math.ceil(paragraph.getLongestLine()) + pad * 2);
  const height = Math.max(1, Math.ceil(paragraph.getHeight()) + pad * 2);
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new AppError('errors.pdfExport');
  try {
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color('transparent'));
    paragraph.paint(canvas, pad, pad);
    surface.flush();
    const snapshot = surface.makeImageSnapshot();
    const png = snapshot.encodeToBytes(ImageFormat.PNG);
    snapshot.dispose();
    return { png, width, height };
  } finally {
    surface.dispose();
  }
}
