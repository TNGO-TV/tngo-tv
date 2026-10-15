import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

/** A generated 320×240 probe. It is not brand media and must be refused. */
export function undersizeFilmArgs(outputPath) {
  return ["-y", "-f", "lavfi", "-i", "color=c=black:s=320x240:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", "1", outputPath];
}

/**
 * @param {typeof spawnSync} [run]
 */
export function ensureUndersizeFilm(run = spawnSync) {
  const directory = mkdtempSync(join(tmpdir(), "tngo-journey-"));
  const outputPath = join(directory, "undersize-320x240.mp4");
  const result = run("ffmpeg", undersizeFilmArgs(outputPath), { encoding: "utf8" });
  if (!result || result.status !== 0) {
    throw new Error("UNDERSIZE_FIXTURE_UNAVAILABLE: ffmpeg could not make the 320×240 probe. No file was uploaded.");
  }
  return outputPath;
}
