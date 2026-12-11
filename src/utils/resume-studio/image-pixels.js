// Device-side pixel check for photos: the server refuses more than 20 megapixels (and a refused parse still costs a daily use),
// so a photo that is clearly too big is stopped here. When the browser cannot read the size, the server decides.
export const MAX_PIXELS = 20_000_000;

/** {width, height} of an image file, or null when this browser cannot read it. */
export async function readImageSize(file, { createImageBitmapFn = globalThis.createImageBitmap } = {}) {
  if (typeof createImageBitmapFn !== "function") return null;
  try {
    const bitmap = await createImageBitmapFn.call(globalThis, file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close?.();
    return size;
  } catch {
    return null;
  }
}

/** "pixels" when the image is over 20 MP, else null. `readSize(file)` is injectable for tests. */
export async function pixelProblem(file, readSize = readImageSize) {
  try {
    const size = await readSize(file);
    return size && size.width * size.height > MAX_PIXELS ? "pixels" : null;
  } catch {
    return null;
  }
}
