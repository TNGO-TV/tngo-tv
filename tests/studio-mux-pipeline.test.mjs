import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
test("Mux queue retains original before requesting signed processing and never calls Stream", async () => {
  const calls = [];
  const { uploadStudioMuxQueue } = await load("lib/client/studio-mux-upload-pipeline.ts", {
    retainOriginal: async (file, scope) => {
      calls.push("original");
      assert.equal(scope.id, "channel_a");
      return { originalId: "original_verified" };
    },
  });
  const fetcher = async (url, init) => {
    calls.push(url);
    assert.match(url, /\/channels\/a\/mux-uploads$/);
    const body = JSON.parse(init.body);
    assert.equal(body.originalId, "original_verified");
    assert.equal(body.format, "story");
    assert.equal(body.filename, "portrait.mp4");
    return Response.json({
      upload: {
        id: "upload_mux",
        assetId: "asset_mux",
        mediaId: "media_mux",
        status: "processing",
      },
    });
  };
  const results = await uploadStudioMuxQueue(
    [
      {
        file: { name: "portrait.mp4", size: 42 },
        metadata: { channelId: "channel_a", channelSlug: "a", format: "story", title: "Story" },
      },
    ],
    { fetcher },
  );
  assert.equal(results[0].ok, true);
  assert.equal(results[0].result.status, "processing_private");
  assert.deepEqual(calls, ["original", "/api/brand-studio/channels/a/mux-uploads"]);
});
test("cancelled uploads cannot retain or ingest media", async () => {
  const { uploadStudioMuxQueue } = await load("lib/client/studio-mux-upload-pipeline.ts", {
    retainOriginal: async () => {
      throw Error("must not run");
    },
  });
  const controller = new AbortController();
  controller.abort();
  const result = await uploadStudioMuxQueue([{ file: { name: "film.mp4" }, metadata: {} }], {
    signal: controller.signal,
  });
  assert.equal(result[0].cancelled, true);
});
