/** RGBA bitmap, 4 bytes per pixel, row-major. Pure data: no DOM. */
export type Bitmap = { width: number; height: number; data: Uint8ClampedArray };

/** Creates an opaque black bitmap. */
export function createBitmap(width: number, height: number): Bitmap {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width, height, data };
}

/** Fills an axis-aligned rectangle with an opaque gray level (clipped to the bitmap). */
export function fillRect(
  bmp: Bitmap,
  x: number,
  y: number,
  w: number,
  h: number,
  value: number,
): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(bmp.width, x + w);
  const y1 = Math.min(bmp.height, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * bmp.width + xx) * 4;
      bmp.data[i] = value;
      bmp.data[i + 1] = value;
      bmp.data[i + 2] = value;
      bmp.data[i + 3] = 255;
    }
  }
}
