import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("private Studio playback is channel-scoped, signed and never releases media", async () => {
  const [route, player, page] = await Promise.all([
    read("../app/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback/route.ts"),
    read("../app/brand-studio/brand-media-private-preview.tsx"),
    read("../app/brand-studio/studio-app.tsx"),
  ]);

  assert.match(
    route,
    /requireBrandChannel\(request, slug, "brand_viewer", \{ sameOrigin: true \}\)/,
  );
  assert.match(route, /media\.channel_id = \?/);
  assert.match(route, /media\.inclusion_status = 'included_private'/);
  assert.match(route, /media\.release_status = 'draft_only'/);
  assert.match(route, /media\.automatic_publish = 0/);
  assert.match(route, /media\.automatic_syndication = 0/);
  assert.match(route, /upload\.status = 'complete'/);
  assert.match(route, /direct\.status = 'ready'/);
  assert.match(route, /job\.status = 'ready'/);
  assert.match(route, /playback\.playback_status = 'stream_ready'/);
  assert.match(route, /validStreamUid\(media\.providerAssetId\)/);
  assert.match(route, /createStreamPlaybackToken/);
  assert.match(route, /streamSignedHlsUrl/);
  assert.doesNotMatch(route, /\b(?:INSERT|UPDATE|DELETE)\b/);

  assert.match(player, /createPortal/);
  assert.match(player, /Hls\.isSupported\(\)/);
  assert.match(player, /cloudflarestream\\\.com/);
  assert.match(player, /PRIVATE TNGO PLAYER/);
  assert.match(player, /Channel review · not published/);
  assert.match(page, /privatePlaybackReady/);
  assert.match(page, /BrandMediaPrivatePreview/);
  assert.match(page, /officialChannelDisclosure/);
});

test("unfinished direct uploads can be recovered or cancelled without resurrection", async () => {
  const [collection, cancel, complete, streamState, pipeline] = await Promise.all([
    read("../app/api/brand-studio/channels/[slug]/stream-uploads/route.ts"),
    read("../app/api/brand-studio/channels/[slug]/stream-uploads/[uploadId]/route.ts"),
    read("../app/api/brand-studio/channels/[slug]/stream-uploads/[uploadId]/complete/route.ts"),
    read("../lib/server/stream-state.ts"),
    read("../lib/client/stream-upload-pipeline.ts"),
  ]);
  const collectionGet = collection.slice(
    collection.indexOf("export async function GET"),
    collection.indexOf("export async function POST"),
  );

  assert.match(collectionGet, /export async function GET/);
  assert.match(collectionGet, /direct\.status IN \('provisioned', 'transferring'\)/);
  assert.doesNotMatch(collectionGet, /upload_url AS uploadUrl/);
  assert.match(cancel, /requireBrandMediaUpload\(request, uploadId, "brand_editor"/);
  assert.match(cancel, /sameOrigin: true/);
  assert.match(cancel, /media\.release_status = 'draft_only'/);
  assert.match(cancel, /media\.automatic_publish = 0/);
  assert.match(cancel, /media\.automatic_syndication = 0/);
  assert.match(cancel, /NOT IN \('cancelled', 'revoked'\)/);
  assert.match(cancel, /SET status = 'expired', failure_code = 'USER_CANCELLED'/);
  assert.match(cancel, /SET status = 'aborted', failure_code = 'USER_CANCELLED'/);
  assert.match(cancel, /status = 'upload_aborted'/);
  assert.match(cancel, /inclusion_status = 'excluded'/);
  assert.match(cancel, /await deleteStreamVideo/);
  assert.doesNotMatch(cancel, /DELETE FROM/);

  assert.match(complete, /record\.directStatus === "expired"/);
  assert.match(complete, /AND status <> 'expired'/);
  assert.match(complete, /DIRECT_UPLOAD_STATE_CHANGED/);
  assert.match(streamState, /AND status <> 'upload_aborted'/);
  assert.match(streamState, /AND status <> 'expired'/);
  assert.match(streamState, /status NOT IN \('aborting', 'aborted'\)/);
  assert.match(pipeline, /method: "DELETE"/);
  assert.match(pipeline, /safeToClose !== true/);
  assert.match(pipeline, /completedUpload\.providerAssetId !== session\.providerAssetId/);
});

test("Channel Studio reports processing honestly and protects active transfers", async () => {
  const [page, uploader, reconcile] = await Promise.all([
    read("../app/brand-studio/studio-app.tsx"),
    read("../app/brand-studio/brand-media-uploader.tsx"),
    read("../app/api/brand-studio/channels/[slug]/stream-uploads/[uploadId]/reconcile/route.ts"),
  ]);

  assert.match(page, /window\.setInterval/);
  assert.match(page, /window\.clearInterval/);
  assert.match(page, /Refresh status/);
  assert.match(page, /directUploadsToReconcile/);
  assert.match(page, /\.slice\(0, 3\)/);
  assert.match(page, /stream-uploads\/\$\{encodeURIComponent\(media\.uploadId!\)\}\/reconcile/);
  assert.match(page, /provider_error/);
  assert.match(page, /Cloudflare could not prepare this film/);
  assert.match(uploader, /beforeunload/);
  assert.match(uploader, /20-file queue limit/);
  assert.match(uploader, /Unfinished private transfers/);
  assert.match(uploader, /Select the same source file to resume/);
  assert.match(uploader, /Cancel active transfers/);
  assert.match(reconcile, /requireBrandMediaUpload\(request, uploadId, "brand_editor"/);
  assert.match(reconcile, /sameOrigin: true/);
  assert.match(reconcile, /getStreamVideo\(record\.providerAssetId\)/);
  assert.match(reconcile, /persistStreamVideoState/);
  assert.match(reconcile, /media\.automatic_publish = 0/);
  assert.match(reconcile, /media\.automatic_syndication = 0/);
  assert.doesNotMatch(reconcile, /UPDATE official_channel_media/);
});
