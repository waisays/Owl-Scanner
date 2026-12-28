// editor.ts - Types shared by the page editor screen and the image editing services.
// All coordinates are in IMAGE PIXELS of the current working image (not screen points),
// so marks stay in place no matter how large the preview is drawn.

export type Point = { x: number; y: number };

/** Four corners in the order top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point];

/** An image file produced by the editor, with its real pixel size. */
export type WorkingImage = { uri: string; width: number; height: number };

export type InkColor = 'inkDark' | 'inkBlue' | 'inkRed';

/** A freehand line. Eraser strokes paint with paper white; fill strokes mark what smart erase removes. */
export type Stroke = {
  id: string;
  tool: 'pen' | 'eraser' | 'fill';
  color: InkColor | 'inkPaper' | 'accent';
  width: number;
  points: Point[];
};

/** A line of text placed with its baseline starting at (x, y). */
export type TextMark = {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  color: InkColor;
};

/** Everything drawn on top of the page in the Markup tool. */
export type Markup = {
  strokes: Stroke[];
  texts: TextMark[];
  /** Diagonal, repeated, semi-transparent text across the page; null = none. */
  watermark: string | null;
};
