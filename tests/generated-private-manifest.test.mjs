import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("regenerating the media inventory never restores public video paths", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "media-inventory-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "scripts"));
  await mkdir(join(root, "data"));
  const generator = "scripts/generate-v11-media-manifest.mjs";
  for (const path of [
    generator,
    "data/hardy-drive-manifest.json",
    "data/pof-video-intake-manifest.json",
    "data/selected-brand-media.json",
  ]) {
    await cp(path, join(root, path));
  }
  execFileSync(process.execPath, [generator], { cwd: root });
  const manifest = JSON.parse(
    await readFile(join(root, "data/official-channel-media.json"), "utf8"),
  );
  const videos = manifest.items.filter((item) => item.mediaKind === "video");
  assert.ok(videos.length > 0);
  for (const video of videos) {
    assert.equal(video.previewPlaybackPath, null);
    assert.equal(video.localPreviewPath, null);
    assert.equal(video.playbackStatus, "awaiting_private_archive");
  }
});
