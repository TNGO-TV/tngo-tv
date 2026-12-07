import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("private Studio playback is channel-scoped, signed Mux and never releases media", async () => {
  const [route, player, page] = await Promise.all([
    read("../app/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback/route.ts"),
    read("../app/brand-studio/brand-media-private-preview.tsx"),
    read("../app/brand-studio/studio-app.tsx"),
  ]);

  assert.match(
    route,
    /requireBrandChannel\(request, slug, "brand_viewer", \{ sameOrigin: true \}\)/,
  );
  assert.match(route, /media\.channel_id=\?/);
  assert.match(route, /media\.automatic_publish=0 AND media\.automatic_syndication=0/);
  assert.match(route, /upload\.status='archive_validated'/);
  assert.match(route, /playback\.source_kind='mux' AND playback\.playback_status='stream_ready'/);
  assert.match(route, /mux\.status='ready' AND mux\.playback_policy='signed'/);
  assert.match(route, /issueMuxPlayback/);
  assert.doesNotMatch(route, /\b(?:INSERT|UPDATE|DELETE)\b/);
  assert.doesNotMatch(route, /stream_direct_uploads|cloudflare/i);

  assert.match(player, /createPortal/);
  assert.match(player, /<TngoPlayer[\s\S]*?mode="private_preview"/);
  assert.match(player, /endpointMethod="POST"/);
  assert.doesNotMatch(player, /cloudflarestream/);
  assert.match(player, /PRIVATE TNGO PLAYER/);
  assert.match(player, /Channel review · not published/);
  assert.match(page, /privatePlaybackReady/);
  assert.match(page, /BrandMediaPrivatePreview/);
  assert.match(page, /officialChannelDisclosure/);
});

test("Channel Studio refreshes Mux processing honestly and protects active transfers", async () => {
  const [page, uploader] = await Promise.all([
    read("../app/brand-studio/studio-app.tsx"),
    read("../app/brand-studio/brand-media-uploader.tsx"),
  ]);

  assert.match(page, /window\.setInterval/);
  assert.match(page, /window\.clearInterval/);
  assert.match(page, /Refresh status/);
  assert.match(page, /\/mux-uploads`/);
  assert.doesNotMatch(page, /stream-uploads/);
  assert.match(uploader, /beforeunload/);
  assert.match(uploader, /20-file queue limit/);
});
