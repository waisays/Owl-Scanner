// imageEditor.ts - Applies page edits on the device and writes each result as a new JPEG
// in the editor temp folder (so every step can be undone):
//   - rotateImage / resizeImage: expo-image-manipulator
//   - straightenImage: perspective crop with Skia (corner quad -> flat rectangle)
//   - filterImage / filterPreview: Skia colour matrix (full size, or a small data-URI preview)
//   - drawMarkup: pen and eraser strokes, text and a repeated diagonal watermark with Skia
//   - drawOnSheet: several images at given places on one white sheet (ID card mode)
//   - evenLightImage: removes shadows and adds the receipt or whiteboard look (evenLight.ts)
//   - coverImage: paints solid boxes into the pixels (Redact tool)
//   - savePageEdit: copies the final image into the document folder and updates the page
//   - readSmallRgba: a small RGBA copy of an image for page edge detection (pageDetect.ts)
// Skia renders on a CPU raster surface, which works the same on every device.
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  AlphaType,
  BlendMode,
  ColorType,
  FilterMode,
  ImageFormat,
  FontWeight,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  type SkCanvas,
  type SkImage,
} from '@shopify/react-native-skia';
import * as pagesRepo from '../db/pages';
import { colors } from '../theme';
import type { Markup, Quad, WorkingImage } from '../types/editor';
import type { Page, PageFilter } from '../types/models';
import { AppError } from '../utils/errors';
import { createId } from '../utils/ids';
import { deleteFileQuietly, documentDir, editDir, ensureDir, toFileUri } from '../utils/paths';
import { refreshThumbnail } from './storage';
import { EVEN_MATRICES, paperMap, type EvenLook } from './evenLight';
import { FILTER_MATRICES, fullQuad, homography, isValidQuad, quadOutputSize } from './imageFilters';

const JPEG_QUALITY = 90; // Skia quality, 0-100
const MANIPULATOR_QUALITY = 0.9; // expo-image-manipulator quality, 0-1
const PREVIEW_EDGE = 900;

/** Wraps an editing step so callers always get an AppError('errors.editor'). */
async function step<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.editor', e);
  }
}

/** Decodes an image file into a Skia image. */
async function loadSkImage(uri: string): Promise<SkImage> {
  const data = await Skia.Data.fromURI(toFileUri(uri));
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) throw new AppError('errors.editor');
  return image;
}

/** Draws onto a fresh raster surface and returns the encoded JPEG bytes. */
function renderJpeg(width: number, height: number, draw: (canvas: SkCanvas) => void): Uint8Array {
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new AppError('errors.editor');
  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color(colors.inkPaper)); // JPEG has no transparency: start on paper white
  draw(canvas);
  surface.flush();
  const snapshot = surface.makeImageSnapshot();
  const bytes = snapshot.encodeToBytes(ImageFormat.JPEG, JPEG_QUALITY);
  snapshot.dispose();
  surface.dispose();
  return bytes;
}

/** Writes JPEG bytes as a new file in the editor temp folder. */
function writeEditFile(bytes: Uint8Array): string {
  const file = new File(ensureDir(editDir()), `${createId()}.jpg`);
  file.create({ overwrite: true });
  file.writeSync(bytes);
  return file.uri;
}

/** Moves an expo-image-manipulator result into the editor temp folder. */
function moveToEditDir(saved: { uri: string; width: number; height: number }): WorkingImage {
  const dest = new File(ensureDir(editDir()), `${createId()}.jpg`);
  new File(saved.uri).moveSync(dest);
  return { uri: dest.uri, width: saved.width, height: saved.height };
}

/** Reads the real pixel size of an image file. */
export const measureImage = (uri: string): Promise<WorkingImage> =>
  step(async () => {
    const ref = await ImageManipulator.manipulate(toFileUri(uri)).renderAsync();
    return { uri, width: ref.width, height: ref.height };
  });

/**
 * Decodes an image and returns a downscaled RGBA copy (long edge <= maxEdge) for page
 * edge detection. Skia draws the scaled copy on a CPU surface and reads its pixels back.
 */
export const readSmallRgba = (
  uri: string,
  maxEdge: number,
): Promise<{ data: Uint8Array; width: number; height: number; sourceWidth: number; sourceHeight: number }> =>
  step(async () => {
    const image = await loadSkImage(uri);
    try {
      const sourceWidth = image.width();
      const sourceHeight = image.height();
      const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      const surface = Skia.Surface.Make(width, height);
      if (!surface) throw new AppError('errors.editor');
      try {
        const canvas = surface.getCanvas();
        canvas.drawImageRectOptions(
          image,
          Skia.XYWHRect(0, 0, sourceWidth, sourceHeight),
          Skia.XYWHRect(0, 0, width, height),
          FilterMode.Linear,
          MipmapMode.Linear,
          Skia.Paint(),
        );
        surface.flush();
        const snapshot = surface.makeImageSnapshot();
        const pixels = snapshot.readPixels(0, 0, {
          width,
          height,
          colorType: ColorType.RGBA_8888,
          alphaType: AlphaType.Unpremul,
        });
        snapshot.dispose();
        // RGBA_8888 always comes back as bytes; a float array would mean an unexpected format.
        if (!(pixels instanceof Uint8Array)) throw new AppError('errors.editor');
        return { data: pixels, width, height, sourceWidth, sourceHeight };
      } finally {
        surface.dispose();
      }
    } finally {
      image.dispose();
    }
  });

/** Turns the page by 90-degree steps (positive = clockwise). */
export const rotateImage = (src: WorkingImage, degrees: number): Promise<WorkingImage> =>
  step(async () => {
    const ref = await ImageManipulator.manipulate(toFileUri(src.uri)).rotate(degrees).renderAsync();
    return moveToEditDir(await ref.saveAsync({ compress: MANIPULATOR_QUALITY, format: SaveFormat.JPEG }));
  });

/** Scales the page so its long edge is `longEdge` px (never enlarges). */
export const resizeImage = (src: WorkingImage, longEdge: number): Promise<WorkingImage> =>
  step(async () => {
    if (Math.max(src.width, src.height) <= longEdge) return src;
    const size = src.width >= src.height ? { width: longEdge } : { height: longEdge };
    const ref = await ImageManipulator.manipulate(toFileUri(src.uri)).resize(size).renderAsync();
    return moveToEditDir(await ref.saveAsync({ compress: MANIPULATOR_QUALITY, format: SaveFormat.JPEG }));
  });

/**
 * Perspective crop: the area inside `quad` (image pixels) becomes a flat rectangle.
 * A plain rectangle quad is an ordinary crop.
 */
export const straightenImage = (src: WorkingImage, quad: Quad): Promise<WorkingImage> =>
  step(async () => {
    if (!isValidQuad(quad)) throw new AppError('errors.editor');
    const { width, height } = quadOutputSize(quad);
    const h = homography(quad, fullQuad(width, height));
    if (!h) throw new AppError('errors.editor');
    const image = await loadSkImage(src.uri);
    try {
      const bytes = renderJpeg(width, height, (canvas) => {
        canvas.concat(Skia.Matrix(h));
        const rect = Skia.XYWHRect(0, 0, image.width(), image.height());
        canvas.drawImageRectOptions(image, rect, rect, FilterMode.Linear, MipmapMode.None, Skia.Paint());
      });
      return { uri: writeEditFile(bytes), width, height };
    } finally {
      image.dispose();
    }
  });

/** Draws images into boxes on a white sheet of the given pixel size. */
export const drawOnSheet = (
  items: { uri: string; box: { x: number; y: number; width: number; height: number } }[],
  sheet: { width: number; height: number },
): Promise<WorkingImage> =>
  step(async () => {
    const images: SkImage[] = [];
    try {
      for (const item of items) images.push(await loadSkImage(item.uri));
      const bytes = renderJpeg(sheet.width, sheet.height, (canvas) => {
        images.forEach((image, i) => {
          const { x, y, width, height } = items[i].box;
          canvas.drawImageRectOptions(
            image,
            Skia.XYWHRect(0, 0, image.width(), image.height()),
            Skia.XYWHRect(x, y, width, height),
            FilterMode.Linear,
            MipmapMode.Linear,
            Skia.Paint(),
          );
        });
      });
      return { uri: writeEditFile(bytes), width: sheet.width, height: sheet.height };
    } finally {
      images.forEach((image) => image.dispose());
    }
  });

/**
 * A new JPEG with solid black boxes (whole pixels). The picture is decoded, painted and
 * encoded again, so the covered pixels and all details stored in the old file are gone.
 */
export const coverImage = (src: WorkingImage, boxes: { x: number; y: number; width: number; height: number }[]): Promise<WorkingImage> =>
  step(async () => {
    const image = await loadSkImage(src.uri);
    try {
      const width = image.width();
      const height = image.height();
      // The boxes were measured on this picture; another size would put them in the wrong place.
      if (width !== src.width || height !== src.height) throw new AppError('errors.editor');
      const bytes = renderJpeg(width, height, (canvas) => {
        canvas.drawImage(image, 0, 0);
        const paint = Skia.Paint();
        paint.setAntiAlias(false);
        paint.setColor(Skia.Color(colors.redaction));
        for (const b of boxes) canvas.drawRect(Skia.XYWHRect(b.x, b.y, b.width, b.height), paint);
      });
      return { uri: writeEditFile(bytes), width, height };
    } finally {
      image.dispose();
    }
  });

/**
 * Evens out the light and applies the receipt or whiteboard look. The background map is
 * drawn inverted with "colour dodge", which is a division: photo / (1 - (1 - background)).
 */
export const evenLightImage = (src: WorkingImage, look: EvenLook): Promise<WorkingImage> =>
  step(async () => {
    const small = await readSmallRgba(src.uri, 480);
    const map = paperMap(small.data, small.width, small.height);
    const inverted = map.data.map((value, i) => (i % 4 === 3 ? 255 : 255 - value));
    const image = await loadSkImage(src.uri);
    const light = Skia.Image.MakeImage(
      { width: map.width, height: map.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Opaque },
      Skia.Data.fromBytes(inverted),
      map.width * 4,
    );
    try {
      if (!light) throw new AppError('errors.editor');
      const width = image.width();
      const height = image.height();
      const bytes = renderJpeg(width, height, (canvas) => {
        // Both drawings go into one layer; its colour matrix runs on the finished division.
        const layer = Skia.Paint();
        layer.setColorFilter(Skia.ColorFilter.MakeMatrix(EVEN_MATRICES[look]));
        canvas.saveLayer(layer);
        canvas.drawImage(image, 0, 0);
        const divide = Skia.Paint();
        divide.setBlendMode(BlendMode.ColorDodge);
        canvas.drawImageRectOptions(
          light,
          Skia.XYWHRect(0, 0, map.width, map.height),
          Skia.XYWHRect(0, 0, width, height),
          FilterMode.Linear,
          MipmapMode.None,
          divide,
        );
        canvas.restore();
      });
      return { uri: writeEditFile(bytes), width, height };
    } finally {
      image.dispose();
      light?.dispose();
    }
  });

/** Draws `image` at `scale` with the colour matrix of `filter`. */
function drawFiltered(canvas: SkCanvas, image: SkImage, filter: PageFilter, scale: number) {
  const paint = Skia.Paint();
  paint.setColorFilter(Skia.ColorFilter.MakeMatrix(FILTER_MATRICES[filter]));
  const src = Skia.XYWHRect(0, 0, image.width(), image.height());
  const dst = Skia.XYWHRect(0, 0, image.width() * scale, image.height() * scale);
  canvas.drawImageRectOptions(image, src, dst, FilterMode.Linear, MipmapMode.None, paint);
}

/** Applies a page look at full size. */
export const filterImage = (src: WorkingImage, filter: PageFilter): Promise<WorkingImage> =>
  step(async () => {
    if (filter === 'original') return src;
    const image = await loadSkImage(src.uri);
    try {
      const bytes = renderJpeg(image.width(), image.height(), (canvas) => drawFiltered(canvas, image, filter, 1));
      return { uri: writeEditFile(bytes), width: image.width(), height: image.height() };
    } finally {
      image.dispose();
    }
  });

/** A small preview of a page look as a data URI (fast enough to run on every tap). */
export const filterPreview = (src: WorkingImage, filter: PageFilter): Promise<string> =>
  step(async () => {
    const image = await loadSkImage(src.uri);
    try {
      const scale = Math.min(1, PREVIEW_EDGE / Math.max(image.width(), image.height()));
      const w = Math.max(1, Math.round(image.width() * scale));
      const h = Math.max(1, Math.round(image.height() * scale));
      const surface = Skia.Surface.Make(w, h);
      if (!surface) throw new AppError('errors.editor');
      drawFiltered(surface.getCanvas(), image, filter, scale);
      surface.flush();
      const snapshot = surface.makeImageSnapshot();
      const base64 = snapshot.encodeToBase64(ImageFormat.JPEG, 80);
      snapshot.dispose();
      surface.dispose();
      return `data:image/jpeg;base64,${base64}`;
    } finally {
      image.dispose();
    }
  });

/**
 * One line of bold text as a Skia paragraph: it shapes every script (Urdu, Arabic, Hindi,
 * Chinese ...) with the phone's fonts, which plain drawText cannot do. `x`, `y` = start of
 * the baseline, the same as SVG text in the on-screen preview.
 */
function textLine(text: string, size: number, color: Float32Array) {
  const builder = Skia.ParagraphBuilder.Make();
  builder.pushStyle({ color, fontSize: size, fontStyle: { weight: FontWeight.Bold } });
  builder.addText(text);
  const paragraph = builder.build();
  paragraph.layout(100000); // one line: never wrap
  const baseline = paragraph.getLineMetrics()[0]?.baseline ?? size;
  return {
    width: paragraph.getLongestLine(),
    draw: (canvas: SkCanvas, x: number, y: number) => paragraph.paint(canvas, x, y - baseline),
  };
}

/** Size of watermark text relative to the page. Shared with the on-screen preview. */
export const watermarkFontSize = (width: number, height: number) => Math.round(Math.min(width, height) * 0.08);
export const WATERMARK_OPACITY = 0.22;
export const WATERMARK_ANGLE = -30;

/** True when there is anything to draw. */
export const hasMarkup = (m: Markup) => m.strokes.length > 0 || m.texts.length > 0 || !!m.watermark;

/** Burns strokes, text and the watermark into the page. */
export const drawMarkup = (src: WorkingImage, markup: Markup): Promise<WorkingImage> =>
  step(async () => {
    if (!hasMarkup(markup)) return src;
    const image = await loadSkImage(src.uri);
    try {
      const width = image.width();
      const height = image.height();
      const bytes = renderJpeg(width, height, (canvas) => {
        canvas.drawImage(image, 0, 0);

        for (const stroke of markup.strokes) {
          const paint = Skia.Paint();
          paint.setAntiAlias(true);
          paint.setStyle(PaintStyle.Stroke);
          paint.setStrokeWidth(stroke.width);
          paint.setStrokeCap(StrokeCap.Round);
          paint.setStrokeJoin(StrokeJoin.Round);
          paint.setColor(Skia.Color(colors[stroke.color]));
          if (stroke.points.length === 1) {
            // A single tap is a dot.
            const p = stroke.points[0];
            paint.setStyle(PaintStyle.Fill);
            canvas.drawCircle(p.x, p.y, stroke.width / 2, paint);
          } else {
            const points = stroke.points.map((p) => Skia.Point(p.x, p.y));
            canvas.drawPath(Skia.Path.Polygon(points, false), paint);
          }
        }

        for (const mark of markup.texts) {
          textLine(mark.text, mark.size, Skia.Color(colors[mark.color])).draw(canvas, mark.x, mark.y);
        }

        if (markup.watermark) {
          const size = watermarkFontSize(width, height);
          const ink = Float32Array.from(Skia.Color(colors.inkWatermark));
          ink[3] = WATERMARK_OPACITY;
          const line = textLine(markup.watermark, size, ink);
          // Rotate around the page centre and tile rows so the whole page is covered.
          canvas.save();
          canvas.rotate(WATERMARK_ANGLE, width / 2, height / 2);
          const diagonal = Math.hypot(width, height);
          const stepY = size * 4;
          const stepX = line.width + size * 2;
          for (let y = height / 2 - diagonal / 2; y < height / 2 + diagonal / 2; y += stepY) {
            for (let x = width / 2 - diagonal / 2; x < width / 2 + diagonal / 2; x += stepX) {
              line.draw(canvas, x, y);
            }
          }
          canvas.restore();
        }
      });
      return { uri: writeEditFile(bytes), width, height };
    } finally {
      image.dispose();
    }
  });

/**
 * Stores the edited image as the page's current image. The untouched capture
 * (original_uri) is kept so "Start over" can always return to it. The previous edited
 * image is deleted unless it is the original.
 */
export const savePageEdit = (page: Page, edited: WorkingImage, filter: PageFilter): Promise<void> =>
  step(async () => {
    let nextUri = page.originalUri;
    if (edited.uri !== page.originalUri) {
      // An edited result: copy it out of the temp folder into the document folder.
      const dest = new File(ensureDir(documentDir(page.documentId)), `${createId()}.jpg`);
      new File(toFileUri(edited.uri)).copySync(dest);
      nextUri = dest.uri;
    }
    try {
      await pagesRepo.updatePageImage(page.id, nextUri, edited.width, edited.height, filter);
    } catch (e) {
      if (nextUri !== page.originalUri) deleteFileQuietly(nextUri);
      throw e;
    }
    if (page.imageUri !== page.originalUri && page.imageUri !== nextUri) deleteFileQuietly(page.imageUri);
    if (page.position === 0) await refreshThumbnail(page.documentId);
  });

/** Deletes the editor's intermediate files (after saving or leaving the editor). */
export function clearEditFiles(): void {
  try {
    const dir = editDir();
    if (dir.exists) dir.delete();
  } catch {
    // Leftovers live in the cache folder and are removed by "Clear temporary files".
  }
}
