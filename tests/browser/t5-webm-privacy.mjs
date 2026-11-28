import { launchBrowser } from "../support/browser.mjs";
// Real Chromium encode/decode exercise for the server WebM scrubber; no ffmpeg or provider credentials.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { load } from "../helpers/studios-fixture.mjs";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
const browser = await launchBrowser(chromium, {
    args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
  }),
  folder = "docs/testing/evidence/T5-B";
await mkdir(folder, { recursive: true });
try {
  const page = await browser.newPage();
  await page.setContent("<body></body>");
  const encoded = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 90;
    c.height = 160;
    const ctx = c.getContext("2d"),
      stream = c.captureStream(10),
      chunks = [];
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8" });
    const finished = new Promise((resolve) => {
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
        let raw = "";
        for (const b of bytes) raw += String.fromCharCode(b);
        resolve(btoa(raw));
      };
    });
    recorder.start();
    const timer = setInterval(() => {
      ctx.fillStyle = "#151816";
      ctx.fillRect(0, 0, 90, 160);
      stream.getVideoTracks()[0].requestFrame?.();
    }, 50);
    await new Promise((r) => setTimeout(r, 1200));
    recorder.stop();
    clearInterval(timer);
    const result = await finished;
    stream.getTracks().forEach((t) => t.stop());
    return result;
  });
  const original = Buffer.from(encoded, "base64"),
    marker = Buffer.from("PRIVATE_LOCATION_MARKER");
  assert.ok(original.length > 20);
  const element = (hex, payload) => {
    assert.ok(payload.length < 127);
    return Buffer.concat([Buffer.from(hex, "hex"), Buffer.from([0x80 | payload.length]), payload]);
  };
  const tags = element(
    "1254c367",
    element(
      "7373",
      Buffer.concat([
        element("63c0", Buffer.alloc(0)),
        element(
          "67c8",
          Buffer.concat([element("45a3", Buffer.from("LOCATION")), element("4487", marker)]),
        ),
      ]),
    ),
  );
  const segment = original.indexOf(Buffer.from("18538067", "hex"));
  assert.ok(segment > 0);
  const sizeOffset = segment + 4;
  let sizeLength = 1,
    mask = 0x80;
  while (!(original[sizeOffset] & mask)) {
    sizeLength++;
    mask >>= 1;
  }
  const payloadOffset = sizeOffset + sizeLength,
    withMetadata = Buffer.concat([original, tags]);
  let size = BigInt(withMetadata.length - payloadOffset);
  for (let n = sizeLength - 1; n >= 0; n--) {
    withMetadata[sizeOffset + n] = Number(size & 255n);
    size >>= 8n;
  }
  withMetadata[sizeOffset] |= 1 << (8 - sizeLength);
  const domain = await load("lib/domain/social.ts"),
    { sanitiseStoryWebm } = await load("lib/domain/social-webm.ts", domain),
    clean = sanitiseStoryWebm(withMetadata);
  assert.equal(Buffer.from(clean).includes(marker), false);
  const playback = await page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)),
      v = document.createElement("video");
    v.muted = true;
    v.src = URL.createObjectURL(new Blob([bytes], { type: "video/webm" }));
    document.body.append(v);
    await v.play();
    await new Promise((r) => setTimeout(r, 250));
    const result = {
      width: v.videoWidth,
      height: v.videoHeight,
      decoded: v.readyState >= 2,
      currentTime: v.currentTime,
    };
    v.pause();
    URL.revokeObjectURL(v.src);
    return result;
  }, Buffer.from(clean).toString("base64"));
  assert.equal(playback.width * 16, playback.height * 9);
  assert.equal(playback.decoded, true);
  assert.ok(playback.currentTime > 0);
  await writeFile(
    folder + "/webm-privacy.json",
    JSON.stringify(
      {
        metadataStripped: true,
        nativeDecode: true,
        width: playback.width,
        height: playback.height,
        boundary: "Locally encoded VP8 fixture with injected metadata; no provider calls",
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
