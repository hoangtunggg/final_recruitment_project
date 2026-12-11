// What the parse waiting indicator says. Real elapsed time only: no percentage and no progress value exist here,
// because the server reports none (OCR can take about a minute, and a made-up bar would be a lie).
export const OCR_NOTICE_AFTER_MS = 10_000;

/** @returns {{showOcr: boolean, seconds: number}} showOcr: an image at once, any other file after 10 s; seconds: whole seconds waited. */
export function waitingState({ isImage, elapsedMs }) {
  const ms = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  return { showOcr: Boolean(isImage) || ms >= OCR_NOTICE_AFTER_MS, seconds: Math.floor(ms / 1000) };
}
