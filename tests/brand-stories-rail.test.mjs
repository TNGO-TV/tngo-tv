import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative, encoding = "utf8") => readFile(new URL(`../${relative}`, import.meta.url), encoding);

function jpegSize(bytes) {
  for (let i = 2; i < bytes.length;) {
    if (bytes[i] !== 0xff) { i += 1; continue; }
    const marker = bytes[i + 1];
    const length = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  throw new Error("not a JPEG");
}

test("brand Stories use real portrait posters, never landscape card art", async () => {
  const library = await read("app/manufacturers/official-media-library.tsx");
  const row = library.slice(library.indexOf("function FormatRow"), library.indexOf("function PlayerIcon"));
  assert.match(row, /kind === "stories" \? storyPoster\(item\) : item\.cardArtworkPath/);
  const posters = [...library.matchAll(/(official_media_[a-z0-9]+): "([^"]+)"/g)];
  assert.ok(posters.length > 0);
  for (const [, , path] of posters) {
    assert.match(path, /\.jpe?g$/);
    const { width, height } = jpegSize(await read(`public${path}`, null));
    assert.ok(height > width, `${path} is portrait`);
    assert.ok(Math.abs(width / height - 9 / 16) < 0.05, `${path} is about 9:16 (${width}x${height})`);
  }
});

test("brand Stories rail draws 9:16 tiles filled by the poster with two-line titles", async () => {
  const css = await read("app/manufacturers/official-media-library.css");
  const stories = css.slice(css.indexOf("/* Stories: 9:16 tiles"));
  assert.match(stories, /\.officialChannelPage \.officialFormat-stories \.officialMediaVisual \{[^}]*aspect-ratio: 9 \/ 16/);
  assert.match(stories, /\.officialChannelPage \.officialFormat-stories \.officialMediaVisual > img \{[^}]*object-fit: cover/);
  assert.match(stories, /\.officialChannelPage \.officialFormat-stories \.officialMediaBody h3 \{[^}]*-webkit-line-clamp: 2/);
});
