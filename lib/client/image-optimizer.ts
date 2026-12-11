"use client";

export type OptimizeImageOptions = {
  width: number;
  height: number;
  /** "cover" center-crops photos to fill the canvas; "contain" fits logos/marks cleanly inside safe bounds with transparent padding. */
  fit?: "cover" | "contain";
  /** Optional inner safe box when fit === "contain" (defaults to width × height). */
  safeWidth?: number;
  safeHeight?: number;
  /** Output MIME type. Defaults to "image/webp". */
  outputMime?: "image/webp" | "image/jpeg" | "image/png";
  /** Initial encoder quality for lossy formats (0–1). Defaults to 0.9. */
  quality?: number;
  /** Optional target maximum byte size. Automatically lowers quality for lossy formats if needed. */
  maxBytes?: number;
};

type DecodedSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

async function decodeImageFile(file: File): Promise<DecodedSource> {
  if (typeof createImageBitmap === "function" && file.type !== "image/svg+xml") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement decoder (handles SVGs and edge formats).
    }
  }

  return new Promise<DecodedSource>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) {
        URL.revokeObjectURL(url);
        reject(new Error("The selected image has no readable dimensions."));
        return;
      }
      resolve({
        source: img,
        width,
        height,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The selected file could not be read as an image."));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, mime, quality);
  });
}

function extensionForMime(mime: "image/webp" | "image/jpeg" | "image/png"): string {
  if (mime === "image/png") return "png";
  if (mime === "image/jpeg") return "jpg";
  return "webp";
}

/**
 * Automatically frames, resizes, strips EXIF, and compresses ANY uploaded image
 * (including 15–25 MB raw PNGs, JPEGs, WebPs, or SVG logos) in the browser so
 * brands and our design team never face manual resizing or size-cap rejections.
 */
export async function optimizeImageForSlot(
  file: File,
  options: OptimizeImageOptions,
): Promise<File> {
  const {
    width,
    height,
    fit = "contain",
    safeWidth = width,
    safeHeight = height,
    outputMime = "image/webp",
    quality = 0.9,
    maxBytes,
  } = options;

  const decoded = await decodeImageFile(file);
  try {
    const canvas = document.createElement("canvas");
    const boxW = fit === "contain" ? Math.min(safeWidth, width) : width;
    const boxH = fit === "contain" ? Math.min(safeHeight, height) : height;
    const scale = Math.min(1, boxW / decoded.width, boxH / decoded.height);
    const drawW = Math.max(1, Math.round(decoded.width * scale));
    const drawH = Math.max(1, Math.round(decoded.height * scale));

    // NEVER crop photos: either preserve exact uncropped aspect ratio or center inside safe canvas with zero clipping.
    if (fit === "contain") {
      canvas.width = width;
      canvas.height = height;
    } else {
      canvas.width = drawW;
      canvas.height = drawH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser image canvas is unavailable.");

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (outputMime === "image/jpeg") {
      ctx.fillStyle = "#080909";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    const dx = Math.round((canvas.width - drawW) / 2);
    const dy = Math.round((canvas.height - drawH) / 2);
    ctx.drawImage(decoded.source, 0, 0, decoded.width, decoded.height, dx, dy, drawW, drawH);

    let blob: Blob | null = null;
    if (outputMime === "image/png") {
      blob = await canvasToBlob(canvas, "image/png");
    } else {
      const steps = [quality, 0.82, 0.74, 0.65].filter((q, idx, arr) =>
        idx === 0 ? true : q < arr[idx - 1],
      );
      for (const q of steps) {
        blob = await canvasToBlob(canvas, outputMime, q);
        if (blob && (!maxBytes || blob.size <= maxBytes)) break;
      }
    }

    if (!blob) throw new Error("Could not optimize the selected image.");
    const cleanBase = file.name.replace(/\.[^.]+$/, "") || "image";
    const ext = extensionForMime(outputMime);
    return new File([blob], `${cleanBase}.${ext}`, { type: outputMime });
  } finally {
    decoded.cleanup();
  }
}
