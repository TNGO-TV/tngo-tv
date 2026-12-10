// Local Mux test service. Probe the actual private source produced by the
// Story composer before returning asset dimensions to the application.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import path from "node:path";

async function probeSource(browser, response) {
  const page = await browser.newPage();
  try {
    const address = "http://story-fixture.test/source";
    const bytes = Buffer.from(await response.arrayBuffer());
    await page.route(address, (route) =>
      route.fulfill({
        contentType: response.headers.get("content-type") || "video/webm",
        body: bytes,
      }),
    );
    return await page.evaluate(async (url) => {
      const video = document.createElement("video");
      video.muted = true;
      video.src = url;
      document.body.append(video);
      let lastFrame = 0;
      const presented = (_, frame) => {
        lastFrame = Math.max(lastFrame, frame.mediaTime);
        if (!video.ended) video.requestVideoFrameCallback(presented);
      };
      video.requestVideoFrameCallback(presented);
      const ended = new Promise((resolve, reject) => {
        video.onended = resolve;
        video.onerror = () => reject(new Error("Story source failed to decode"));
      });
      await Promise.all([video.play(), ended]);
      return {
        width: video.videoWidth,
        height: video.videoHeight,
        duration: Math.max(lastFrame, video.currentTime),
      };
    }, address);
  } finally {
    await page.close();
  }
}

export function localStoryProvider(getBrowser) {
  const clip = path.resolve("tests/fixtures/media/story-1080x1920.mp4");
  const assets = new Map();
  return {
    clip,
    bindings: {
      MUX_TOKEN_ID: "localSocialStory",
      MUX_TOKEN_SECRET: randomBytes(24).toString("hex"),
      TNGO_MEDIA_SOURCE_SIGNING_SECRET: randomBytes(32).toString("hex"),
    },
    async respond(request, fetchLocalSource) {
      const { pathname } = new URL(request.url);
      if (request.method === "POST" && pathname === "/video/v1/assets") {
        const payload = await request.json();
        const source = new URL(payload.inputs[0].url);
        assert.equal(source.origin, "https://tngo.tv");
        assert.match(source.pathname, /^\/api\/social\/story-source\//);
        assert.deepEqual(payload.playback_policies, ["signed"]);
        const id = "localAsset" + randomBytes(8).toString("hex");
        assets.set(id, source);
        return Response.json({ data: { id } });
      }
      const id = pathname.split("/").at(-1);
      if (request.method === "DELETE" && assets.delete(id))
        return new Response(null, { status: 204 });
      if (request.method === "GET" && assets.has(id)) {
        const response = await fetchLocalSource(assets.get(id).href);
        assert.ok(response.ok, "Local Mux could not retrieve the signed source");
        const video = await probeSource(getBrowser(), response);
        assert.equal(video.width, 720);
        assert.equal(video.height, 1280);
        const { duration } = video;
        assert.ok(duration > 0 && Number.isFinite(duration));
        return Response.json({
          data: {
            id,
            status: "ready",
            duration,
            tracks: [{ type: "video", max_width: video.width, max_height: video.height }],
            playback_ids: [{ id: "localPlayback" + id, policy: "signed" }],
          },
        });
      }
      return new Response("Unknown fixture request", { status: 404 });
    },
  };
}
