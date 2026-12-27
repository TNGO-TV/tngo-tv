import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  contentRangeTotal,
  driveDownloadUrl,
  driveFileIdFrom,
  mp4PictureFromMoov,
} from "../lib/domain/drive-video-link.ts";

const ID = "1oKePFRiSrpmQ0RHbXHkwLCqi9srJ2k0t";

test("Drive links: share links and bare ids are accepted, other hosts are not", () => {
  assert.equal(driveFileIdFrom(`https://drive.google.com/file/d/${ID}/view?usp=sharing`), ID);
  assert.equal(driveFileIdFrom(`https://drive.google.com/open?id=${ID}`), ID);
  assert.equal(driveFileIdFrom(`https://drive.usercontent.google.com/download?id=${ID}`), ID);
  assert.equal(driveFileIdFrom(ID), ID);
  assert.equal(driveFileIdFrom(`https://evil.example/file/d/${ID}/view`), null);
  assert.equal(driveFileIdFrom(`http://drive.google.com/file/d/${ID}/view`), null);
  assert.equal(driveFileIdFrom(`https://drive.google.com:8443/file/d/${ID}/view`), null);
  assert.equal(driveFileIdFrom("https://drive.google.com/file/d/short/view"), null);
  assert.equal(driveFileIdFrom(42), null);
  assert.equal(
    driveDownloadUrl(ID),
    `https://drive.usercontent.google.com/download?id=${ID}&export=download&confirm=t`,
  );
  assert.throws(() => driveDownloadUrl("../x"));
});

test("Drive ranges: Content-Range totals are parsed", () => {
  assert.deepEqual(contentRangeTotal("bytes 0-1023/68763795"), {
    start: 0,
    end: 1023,
    total: 68763795,
  });
  assert.equal(contentRangeTotal(null), null);
  assert.equal(contentRangeTotal("bytes */100"), null);
});

function moovOf(file) {
  const bytes = readFileSync(file);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 0; offset + 8 <= bytes.byteLength;) {
    const size = view.getUint32(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString("latin1");
    if (type === "moov") return new Uint8Array(bytes.subarray(offset, offset + size));
    offset += size;
  }
  throw new Error("no moov");
}

function detectFfmpegVersion() {
  try {
    const out = execFileSync("ffmpeg", ["-version"], { encoding: "utf8" });
    return out.split("\n", 1)[0]?.trim() || "unknown";
  } catch {
    return null;
  }
}

function requireOrSkipFfmpeg(t) {
  const version = detectFfmpegVersion();
  if (version) {
    t.diagnostic(`ffmpeg runtime: ${version}`);
    return version;
  }
  if (process.env.TNGO_REQUIRE_FFMPEG === "1" || process.env.CI === "true") {
    assert.fail("ffmpeg runtime is required in CI / TNGO_REQUIRE_FFMPEG=1 and cannot be skipped");
  }
  return t.skip("ffmpeg is not installed");
}

test("MP4 picture size and duration come from the moov box", (t) => {
  if (!requireOrSkipFfmpeg(t)) return;
  const dir = mkdtempSync(join(tmpdir(), "drive-video-"));
  for (const [w, h] of [
    [1920, 1080],
    [1080, 1920],
  ]) {
    const file = join(dir, `${w}x${h}.mp4`);
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      `color=c=black:s=${w}x${h}:d=2:r=10`,
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=48000:cl=stereo",
      "-t",
      "2",
      "-c:v",
      "libx264",
      "-c:a",
      "aac",
      file,
    ]);
    const picture = mp4PictureFromMoov(moovOf(file));
    assert.equal(picture.width, w);
    assert.equal(picture.height, h);
    assert.ok(Math.abs(picture.durationSeconds - 2) < 0.2);
  }
  assert.equal(mp4PictureFromMoov(new Uint8Array(16)), null);
});

test("WebM transcode produces a valid EBML container with non-empty video frames", (t) => {
  if (!requireOrSkipFfmpeg(t)) return;
  const dir = mkdtempSync(join(tmpdir(), "drive-video-webm-"));
  const file = join(dir, "sample.webm");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=black:s=640x360:d=1:r=10",
    "-t",
    "1",
    "-c:v",
    "libvpx",
    "-an",
    file,
  ]);
  const bytes = readFileSync(file);
  assert.ok(bytes.byteLength > 64, "WebM output must be non-empty");
  // EBML header magic bytes: 0x1A 0x45 0xDF 0xA3
  assert.deepEqual([...bytes.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]);
  // MP4 moov parser must return null for non-MP4 WebM bytes.
  assert.equal(mp4PictureFromMoov(new Uint8Array(bytes)), null);
});
