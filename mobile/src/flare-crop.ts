import { AppError } from "./contracts.ts";
export type Crop = { zoom: number; x: number; y: number };
export function cropGeometry(
  imageWidth: number,
  imageHeight: number,
  boxWidth: number,
  crop: Crop,
) {
  if (
    ![imageWidth, imageHeight, boxWidth].every(
      (v) => Number.isFinite(v) && v > 0,
    ) ||
    imageWidth < 4 ||
    imageHeight < 5 ||
    imageWidth > 30000 ||
    imageHeight > 30000 ||
    ![crop.zoom, crop.x, crop.y].every(Number.isFinite)
  )
    throw new AppError("INVALID_RESPONSE");
  const boxHeight = (boxWidth * 5) / 4,
    zoom = Math.max(1, Math.min(6, imageWidth / 4, imageHeight / 5, crop.zoom)),
    scale = Math.max(boxWidth / imageWidth, boxHeight / imageHeight) * zoom;
  const width = imageWidth * scale,
    height = imageHeight * scale,
    x = Math.max(
      -(width - boxWidth) / 2,
      Math.min((width - boxWidth) / 2, crop.x),
    ),
    y = Math.max(
      -(height - boxHeight) / 2,
      Math.min((height - boxHeight) / 2, crop.y),
    );
  // Crop is applied only after the user confirms this explicit 4:5 editor.
  const sourceWidth = Math.max(4, Math.floor(boxWidth / scale / 4) * 4),
    sourceHeight = (sourceWidth * 5) / 4;
  const originX = Math.max(
    0,
    Math.min(
      imageWidth - sourceWidth,
      Math.round((width - boxWidth) / 2 / scale - x / scale),
    ),
  );
  const originY = Math.max(
    0,
    Math.min(
      imageHeight - sourceHeight,
      Math.round((height - boxHeight) / 2 / scale - y / scale),
    ),
  );
  return {
    zoom,
    x,
    y,
    display: {
      width,
      height,
      left: (boxWidth - width) / 2 + x,
      top: (boxHeight - height) / 2 + y,
    },
    source: { originX, originY, width: sourceWidth, height: sourceHeight },
  };
}

/** Imperative pointer state stays outside React render refs. */
export function createCropGesture(
  imageWidth: number,
  imageHeight: number,
  width: number,
) {
  type Touch = { pageX: number; pageY: number };
  let latest: Crop = { zoom: 1, x: 0, y: 0 };
  let start:
    | { crop: Crop; distance: number; count: number; dx: number; dy: number }
    | undefined;
  const distance = (touches: readonly Touch[]) =>
    touches.length > 1
      ? Math.hypot(
          touches[0].pageX - touches[1].pageX,
          touches[0].pageY - touches[1].pageY,
        )
      : 0;
  const begin = (touches: readonly Touch[], dx: number, dy: number) => {
    start = {
      crop: latest,
      distance: distance(touches),
      count: touches.length,
      dx,
      dy,
    };
  };
  return {
    sync(crop: Crop) {
      latest = { ...crop };
    },
    begin,
    move(touches: readonly Touch[], dx: number, dy: number): Crop {
      if (!start || start.count !== touches.length) begin(touches, dx, dy);
      const initial = start!;
      const geometry = cropGeometry(imageWidth, imageHeight, width, {
        zoom:
          initial.crop.zoom *
          (touches.length > 1 && initial.distance > 0
            ? distance(touches) / initial.distance
            : 1),
        x: initial.crop.x + dx - initial.dx,
        y: initial.crop.y + dy - initial.dy,
      });
      latest = { zoom: geometry.zoom, x: geometry.x, y: geometry.y };
      return latest;
    },
    end() {
      start = undefined;
    },
  };
}
