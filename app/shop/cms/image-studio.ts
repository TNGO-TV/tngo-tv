export type StudioFrameMode = "cover" | "plinth-white" | "plinth-alabaster";

export type NormalisedStudioImage = {
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  originalName: string;
};

const TARGET_WIDTH = 1200;
const TARGET_HEIGHT = 1500;
const MAX_INPUT_BYTES = 16 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

/**
 * Normalises ANY uploaded image into a pristine 4:5 (1200x1500) WebP with EXIF/GPS stripped.
 * Supports smart center-crop ("cover") or studio plinth framing ("plinth-white" / "plinth-alabaster").
 */
export async function normaliseToStudio4x5(
  file: File,
  mode: StudioFrameMode = "plinth-white",
): Promise<NormalisedStudioImage> {
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("Image must be under 16 MB.");
  }
  if (file.type && !ALLOWED_MIME.has(file.type)) {
    throw new Error("Upload a JPEG, PNG, WebP, or AVIF image.");
  }

  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = TARGET_WIDTH;
    canvas.height = TARGET_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser canvas unavailable.");

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const targetRatio = TARGET_WIDTH / TARGET_HEIGHT; // 0.8
    const sourceRatio = bitmap.width / bitmap.height;

    if (mode === "cover") {
      // Smart center-crop to fill 4:5 completely
      let sx = 0;
      let sy = 0;
      let sw = bitmap.width;
      let sh = bitmap.height;
      if (sourceRatio > targetRatio) {
        sw = Math.round(bitmap.height * targetRatio);
        sx = Math.round((bitmap.width - sw) / 2);
      } else {
        sh = Math.round(bitmap.width / targetRatio);
        sy = Math.round((bitmap.height - sh) / 2);
      }
      ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, TARGET_WIDTH, TARGET_HEIGHT);
    } else {
      // Architectural plinth framing with subtle 6% breathing room
      ctx.fillStyle = mode === "plinth-alabaster" ? "#F5F6F1" : "#FFFFFF";
      ctx.fillRect(0, 0, TARGET_WIDTH, TARGET_HEIGHT);
      const padX = Math.round(TARGET_WIDTH * 0.06);
      const padY = Math.round(TARGET_HEIGHT * 0.06);
      const boxW = TARGET_WIDTH - padX * 2;
      const boxH = TARGET_HEIGHT - padY * 2;
      const scale = Math.min(boxW / bitmap.width, boxH / bitmap.height);
      const dw = Math.round(bitmap.width * scale);
      const dh = Math.round(bitmap.height * scale);
      const dx = Math.round((TARGET_WIDTH - dw) / 2);
      const dy = Math.round((TARGET_HEIGHT - dh) / 2);
      ctx.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height, dx, dy, dw, dh);
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.94),
    );
    if (!blob || blob.type !== "image/webp" || blob.size > 8 * 1024 * 1024) {
      throw new Error("Could not encode 4:5 WebP image.");
    }
    const previewUrl = URL.createObjectURL(blob);
    return {
      blob,
      previewUrl,
      width: TARGET_WIDTH,
      height: TARGET_HEIGHT,
      sizeBytes: blob.size,
      originalName: file.name,
    };
  } finally {
    bitmap.close();
  }
}
