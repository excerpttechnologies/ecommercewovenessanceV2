import { BCGpdf417 } from "@barcode-bakery/barcode-pdf417";
import { BCGDrawing, draw } from "@barcode-bakery/barcode-common";

export interface Pdf417Barcode {
  /** Total size in device pixels (scale = 2 modules per pixel-unit). */
  width: number;
  height: number;
  /** Filled rectangles in device pixels; render as SVG <rect> elements. */
  rects: { x: number; y: number; w: number; h: number }[];
}

type Surface = draw.Surface;

/**
 * PDF417 has no DOM canvas in this project, so the barcode is drawn onto a minimal
 * recording surface: every fillRect becomes an SVG rectangle. Black modules are kept,
 * the white background/quiet-zone fill is dropped.
 */
function renderPdf417(value: string, configure: (barcode: BCGpdf417) => void): Pdf417Barcode | null {
  const barcode = new BCGpdf417();
  barcode.setScale(2);
  configure(barcode);
  barcode.parse(value);

  const rects: Pdf417Barcode["rects"] = [];
  const createSurface = (width: number, height: number): Surface => {
    const context = {
      canvas: { width, height },
      fillStyle: "rgb(255, 255, 255)",
      fillRect(x: number, y: number, w: number, h: number) {
        if (context.fillStyle !== "rgb(255, 255, 255)") rects.push({ x, y, w, h });
      },
      beginPath() { },
      ellipse() { },
      fill() { },
      save() { },
      restore() { },
      rotate() { },
      translate() { },
      fillText() { },
      measureText: () => ({
        actualBoundingBoxAscent: 0,
        actualBoundingBoxDescent: 0,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: 0,
      }),
    };
    return { context, createSurface } as unknown as Surface;
  };

  const drawing = new BCGDrawing(createSurface);
  drawing.draw(barcode, { throwException: true });
  const surface = drawing.getImage();
  const width = surface?.context.canvas.width ?? 0;
  const height = surface?.context.canvas.height ?? 0;
  if (!width || !height || !rects.length) return null;
  return { width, height, rects };
}

/**
 * Encode `value` as a PDF417 barcode. Tries the compact automatic layout first and
 * falls back to maximum columns + compact mode for larger payloads. Returns null when
 * the data exceeds PDF417 capacity.
 */
export function pdf417Barcode(value: string): Pdf417Barcode | null {
  const attempts: ((barcode: BCGpdf417) => void)[] = [
    () => undefined,
    (barcode) => {
      barcode.setColumn(30);
      barcode.setCompact(true);
    },
  ];
  for (const configure of attempts) {
    try {
      const result = renderPdf417(value, configure);
      if (result) return result;
    } catch {
      // Payload too large for this configuration — try the next one.
    }
  }
  return null;
}
