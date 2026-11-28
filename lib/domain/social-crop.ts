/** Offsets are fractions of the crop width, so a viewport resize cannot change the saved crop. */
export function flareCropRect(
  imageWidth: number,
  imageHeight: number,
  zoom: number,
  x: number,
  y: number,
) {
  if (
    ![imageWidth, imageHeight, zoom, x, y].every(Number.isFinite) ||
    imageWidth <= 0 ||
    imageHeight <= 0
  )
    throw new Error("INVALID_CROP");
  const scale = Math.max(1 / imageWidth, 1.25 / imageHeight) * Math.max(1, Math.min(5, zoom));
  const dx = Math.max(0, (imageWidth * scale - 1) / 2),
    dy = Math.max(0, (imageHeight * scale - 1.25) / 2);
  const offsetX = Math.max(-dx, Math.min(dx, x)),
    offsetY = Math.max(-dy, Math.min(dy, y));
  return {
    x: (dx - offsetX) / scale,
    y: (dy - offsetY) / scale,
    width: 1 / scale,
    height: 1.25 / scale,
    offsetX,
    offsetY,
  };
}
