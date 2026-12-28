// imageEditor.ts - Applies page edits on the device and writes each result as a new JPEG
// in the editor temp folder (so every step can be undone):
//   - rotateImage / resizeImage: expo-image-manipulator
//   - straightenImage: perspective crop with Skia (corner quad -> flat rectangle)
//   - filterImage / filterPreview: a page look (full size, or a small data-URI preview): colour
//     matrix, and for some looks even light and sharpening (evenLight.ts)
//   - applyLookToPages: the same look for several stored pages
//   - eraseMarks: fills brushed areas from the paper around them (smartErase.ts)
//   - drawMarkup: pen and eraser strokes, text and a repeated diagonal watermark with Skia
//   - drawOnSheet: several images at given places on one white sheet (ID card mode)
//   - coverImage: paints solid boxes into the pixels (Redact tool)
//   - savePageEdit: copies the final image into the document folder and updates the page
//   - readSmallRgba: a small RGBA copy of an image for page edge detection (pageDetect.ts)
// Skia renders on a CPU raster surface, which works the same on every device.
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  AlphaType,
  BlendMode,
  BlurStyle,
  ColorType,
  FilterMode,
  ImageFormat,
  FontWeight,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkPaint,
} from '@shopify/react-native-skia';
import * as pagesRepo from '../db/pages';
import { colors } from '../theme';
import type { Markup, Quad, Stroke, WorkingImage } from '../types/editor';
import type { Page, PageFilter } from '../types/models';
import { AppError, logError } from '../utils/errors';
import { createId } from '../utils/ids';
import { deleteFileQuietly, documentDir, editDir, ensureDir, toFileUri } from '../utils/paths';
import { pause } from '../utils/pause';
import { refreshThumbnail } from './storage';
import { autoPlan, EVEN_MATRICES, paperMap, type LookPlan } from './evenLight';
import { FILTER_MATRICES, fullQuad, homography, isValidQuad, quadOutputSize } from './imageFilters';
import { ERASE_EDGE, fillBrushed } from './smartErase';

const JPEG_QUALITY = 90; // Skia quality, 0-100
const MANIPULATOR_QUALITY = 0.9; // expo-image-manipulator quality, 0-1
const PREVIEW_EDGE = 900;
/** Long edge of the copy that looks are measured on. */
const MEASURE_EDGE = 480;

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

/** A downscaled RGBA copy (long edge <= maxEdge), drawn on a CPU surface and read back. */
function smallRgba(image: SkImage, maxEdge: number): { data: Uint8Array; width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(image.width(), image.height()));
  const width = Math.max(1, Math.round(image.width() * scale));
  const height = Math.max(1, Math.round(image.height() * scale));
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new AppError('errors.editor');
  try {
    surface.getCanvas().drawImageRectOptions(
      image,
      Skia.XYWHRect(0, 0, image.width(), image.height()),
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
    return { data: pixels, width, height };
  } finally {
    surface.dispose();
  }
}

/** A Skia image from RGBA bytes. */
function imageFromRgba(data: Uint8Array, width: number, height: number): SkImage {
  const image = Skia.Image.MakeImage(
    { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Opaque },
    Skia.Data.fromBytes(data),
    width * 4,
  );
  if (!image) throw new AppError('errors.editor');
  return image;
}

/** Small RGBA copy of an image file, with the size of the file's picture. */
export const readSmallRgba = (
  uri: string,
  maxEdge: number,
): Promise<{ data: Uint8Array; width: number; height: number; sourceWidth: number; sourceHeight: number }> =>
  step(async () => {
    const image = await loadSkImage(uri);
    try {
      return { ...smallRgba(image, maxEdge), sourceWidth: image.width(), sourceHeight: image.height() };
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

/** Measures the page when the look needs it. */
function planLook(image: SkImage, filter: PageFilter): LookPlan {
  switch (filter) {
    case 'auto': {
      const small = smallRgba(image, MEASURE_EDGE);
      return autoPlan(small.data, small.width, small.height);
    }
    case 'evenLight':
    case 'receipt':
    case 'whiteboard': {
      const small = smallRgba(image, MEASURE_EDGE);
      return { light: paperMap(small.data, small.width, small.height), sharpen: 0, matrix: EVEN_MATRICES[filter] };
    }
    default:
      return { light: null, sharpen: 0, matrix: FILTER_MATRICES[filter] };
  }
}

/** The colour matrix `m` after every channel was changed to gain * value + shift. */
const afterGain = (m: number[], gain: number, shift: number): number[] =>
  m.map((v, i) => {
    if (i >= 15) return v; // alpha row
    const column = i % 5;
    if (column < 3) return v * gain;
    return column === 4 ? v + (m[i - 4] + m[i - 3] + m[i - 2]) * shift : v;
  });

const INVERT = [-1, 0, 0, 0, 1, 0, -1, 0, 0, 1, 0, 0, -1, 0, 1, 0, 0, 0, 1, 0];

/**
 * Draws the page with a look into width x height.
 * Even light: the background map is drawn inverted with "colour dodge", which is a
 * division: photo / (1 - (1 - background)).
 * Sharpening adds a * (page - blurred page). Skia has no such blend mode, so the inverted
 * blurred page is mixed in and the colour matrix scales the mix back.
 */
function drawLook(canvas: SkCanvas, image: SkImage, plan: LookPlan, width: number, height: number) {
  const { light: map, sharpen: a } = plan;
  const light = map ? imageFromRgba(map.data.map((v, i) => (i % 4 === 3 ? 255 : 255 - v)), map.width, map.height) : null;
  const whole = Skia.XYWHRect(0, 0, width, height);
  const page = (blur: number) => {
    const paint = Skia.Paint();
    if (blur > 0) paint.setImageFilter(Skia.ImageFilter.MakeBlur(blur, blur, TileMode.Clamp));
    canvas.drawImageRectOptions(image, Skia.XYWHRect(0, 0, image.width(), image.height()), whole, FilterMode.Linear, MipmapMode.None, paint);
    if (!light) return;
    const divide = Skia.Paint();
    divide.setBlendMode(BlendMode.ColorDodge);
    canvas.drawImageRectOptions(light, Skia.XYWHRect(0, 0, light.width(), light.height()), whole, FilterMode.Linear, MipmapMode.None, divide);
  };
  try {
    // Everything goes into one layer; its colour matrix runs on the finished picture.
    const layer = Skia.Paint();
    layer.setColorFilter(Skia.ColorFilter.MakeMatrix(a > 0 ? afterGain(plan.matrix, 1 + 2 * a, -a) : plan.matrix));
    canvas.saveLayer(layer);
    page(0);
    if (a > 0) {
      const inverse = Skia.Paint();
      inverse.setColorFilter(Skia.ColorFilter.MakeMatrix(INVERT));
      inverse.setAlphaf(a / (1 + 2 * a));
      canvas.saveLayer(inverse);
      page(Math.max(0.7, Math.max(width, height) / 1600));
      canvas.restore();
    }
    canvas.restore();
  } finally {
    light?.dispose();
  }
}

/** Applies a page look at full size. */
export const filterImage = (src: WorkingImage, filter: PageFilter): Promise<WorkingImage> =>
  step(async () => {
    if (filter === 'original') return src;
    const image = await loadSkImage(src.uri);
    try {
      await pause();
      const plan = planLook(image, filter);
      await pause();
      const width = image.width();
      const height = image.height();
      const bytes = renderJpeg(width, height, (canvas) => drawLook(canvas, image, plan, width, height));
      return { uri: writeEditFile(bytes), width, height };
    } finally {
      image.dispose();
    }
  });

/**
 * Gives stored pages the same look, one after another. Pages that already have it are left
 * alone. A page that fails keeps its picture; the number of failed pages is returned.
 */
export async function applyLookToPages(
  pages: Page[],
  filter: PageFilter,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const todo = pages.filter((p) => p.filter !== filter);
  let failed = 0;
  for (const [i, page] of todo.entries()) {
    onProgress?.(i, todo.length);
    await pause();
    try {
      const result = await filterImage({ uri: page.imageUri, width: page.width, height: page.height }, filter);
      try {
        await savePageEdit(page, result, filter);
      } finally {
        if (result.uri !== page.imageUri) deleteFileQuietly(result.uri);
      }
    } catch (e) {
      logError('editor.applyLook', e);
      failed++;
    }
  }
  return failed;
}

/**
 * Smart erase: what lies below the strokes is replaced by the paper around it. Only the
 * brushed places are redrawn; the rest of the page keeps its full sharpness.
 */
export const eraseMarks = (src: WorkingImage, strokes: Stroke[]): Promise<WorkingImage> =>
  step(async () => {
    if (strokes.length === 0) return src;
    const image = await loadSkImage(src.uri);
    let patch: SkImage | null = null;
    try {
      await pause();
      const width = image.width();
      const height = image.height();
      const small = smallRgba(image, ERASE_EDGE);
      const sx = small.width / width;
      const sy = small.height / height;
      const soft = (s: Stroke) => Math.max(1, s.width * 0.04); // blur of the brush edge
      const filled = await fillBrushed(
        small,
        strokes.map((s) => ({
          // Wider than the visible brush, so its soft edge also lies on filled pixels.
          width: (s.width + 6 * soft(s)) * sx + 4,
          points: s.points.map((p) => ({ x: p.x * sx, y: p.y * sy })),
        })),
      );
      if (!filled) throw new AppError('errors.eraseTooLarge');
      patch = imageFromRgba(filled, small.width, small.height);
      const shader = patch.makeShaderOptions(
        TileMode.Clamp,
        TileMode.Clamp,
        FilterMode.Linear,
        MipmapMode.None,
        Skia.Matrix().scale(1 / sx, 1 / sy),
      );
      await pause();
      const bytes = renderJpeg(width, height, (canvas) => {
        canvas.drawImage(image, 0, 0);
        for (const stroke of strokes) {
          const paint = Skia.Paint();
          paint.setShader(shader);
          paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, soft(stroke), true));
          drawStroke(canvas, stroke, paint);
        }
      });
      return { uri: writeEditFile(bytes), width, height };
    } finally {
      image.dispose();
      patch?.dispose();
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
      drawLook(surface.getCanvas(), image, planLook(image, filter), w, h);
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

/** Draws a freehand line with round ends; a single tap becomes a dot. */
function drawStroke(canvas: SkCanvas, stroke: Stroke, paint: SkPaint) {
  paint.setAntiAlias(true);
  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    paint.setStyle(PaintStyle.Fill);
    canvas.drawCircle(p.x, p.y, stroke.width / 2, paint);
    return;
  }
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeWidth(stroke.width);
  paint.setStrokeCap(StrokeCap.Round);
  paint.setStrokeJoin(StrokeJoin.Round);
  canvas.drawPath(Skia.Path.Polygon(stroke.points.map((p) => Skia.Point(p.x, p.y)), false), paint);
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
          paint.setColor(Skia.Color(colors[stroke.color]));
          drawStroke(canvas, stroke, paint);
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
