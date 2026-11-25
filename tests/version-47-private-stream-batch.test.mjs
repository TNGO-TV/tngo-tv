import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("private Stream preparation requires rights but never requires a public-release decision", async () => {
  const [rights, verifyArchive, complete, submit, source] = await Promise.all([
    read("../app/api/studio/media-uploads/[uploadId]/rights/route.ts"),
    read("../app/api/studio/media-uploads/[uploadId]/verify-archive/route.ts"),
    read("../app/api/studio/media-uploads/[uploadId]/complete/route.ts"),
    read("../app/api/studio/media-processing/[jobId]/submit/route.ts"),
    read("../app/api/internal/stream-source/[assetId]/route.ts"),
  ]);

  assert.match(rights, /const rightsReady =\s*payload\.rightsConfirmed &&\s*new Set\(\["none", "owned", "licensed"\]\)\.has\(musicRightsStatus\)/);
  assert.match(rights, /publicReleaseConfirmed: payload\.publicReleaseConfirmed/);
  assert.match(rights, /automatic_publish = 0/);
  assert.match(rights, /automatic_syndication = 0/);
  assert.match(verifyArchive, /const rightsReady =\s*Boolean\(upload\.rightsConfirmed\) &&\s*new Set\(\["none", "owned", "licensed"\]\)\.has\(upload\.musicRightsStatus\)/);
  assert.match(complete, /const rightsReady =\s*Boolean\(upload\.rightsConfirmed\) &&\s*new Set\(\["none", "owned", "licensed"\]\)\.has\(upload\.musicRightsStatus\)/);
  assert.match(submit, /!job\.rightsConfirmed/);
  assert.match(submit, /\["none", "owned", "licensed"\]/);
  assert.doesNotMatch(submit, /job\.publicReleaseConfirmed/);
  assert.match(source, /mu\.rights_confirmed = 1/);
  assert.doesNotMatch(source, /mu\.public_release_confirmed = 1/);
});

test("public Stream discovery and playback remain explicitly release-gated", async () => {
  const [library, playback, release] = await Promise.all([
    read("../app/api/v1/channels/[slug]/official-media/route.ts"),
    Promise.all([
      read("../app/api/v1/official-channel-media/[itemId]/playback/route.ts"),
      read("../lib/server/published-film.ts"),
    ]).then((sources) => sources.join("\n")),
    read("../app/api/studio/official-channel-media/[mediaId]/release/route.ts"),
  ]);

  for (const source of [library, playback]) {
    assert.match(source, /public_release_confirmed = 1/);
    assert.match(source, /rights_confirmed = 1/);
    assert.match(source, /music_rights_status IN \('none', 'owned', 'licensed'\)/);
    assert.match(source, /public_approved_at IS NOT NULL/);
    assert.match(source, /automatic_publish = 0/);
    assert.match(source, /automatic_syndication = 0/);
  }
  assert.match(release, /action === "approve_public"/);
  assert.match(release, /!record\.publicReleaseConfirmed/);
});

test("owner batch is bounded, resumable and preserves every release decision", async () => {
  const [page, loader] = await Promise.all([
    read("../app/studio/media-review/page.tsx"),
    read("../lib/server/media-review.ts"),
  ]);

  assert.match(page, /runWithConcurrency\(targets, 3/);
  assert.match(page, /publicReleaseConfirmed: item\.rights\.publicReleaseConfirmed/);
  assert.match(page, /const reconcile = item\.stream\.jobStatus === "processing"/);
  assert.match(page, /reconcile \? "reconcile" : "submit"/);
  assert.match(page, /window\.setInterval/);
  assert.match(page, /15_000/);
  assert.match(page, /refreshStreamStatuses/);
  assert.doesNotMatch(page, /statusTimer = window\.setInterval\(\(\) => \{\s*void load\(\)/);
  assert.match(page, /batchAuthorityKey === batchCandidateKey/);
  assert.match(page, /batchMusicSelectionKey === batchCandidateKey/);
  assert.match(page, /No release decision is changed/);
  assert.doesNotMatch(page, /automaticPublish:\s*true|automaticSyndication:\s*true/);
  assert.match(loader, /newest_upload\.channel_id = ocm\.channel_id/);
  assert.match(loader, /newest_upload\.asset_id = ocm\.archive_asset_id/);
  assert.match(loader, /processing\.id AS processingJobId/);
});

test("authenticated brand playback supports both R2 masters and direct Stream uploads", async () => {
  const [playback, channel, page] = await Promise.all([
    read("../app/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback/route.ts"),
    read("../app/api/brand-studio/channels/[slug]/route.ts"),
    read("../app/brand-studio/page.tsx"),
  ]);

  assert.match(playback, /asset\.kind = 'video_master'/);
  assert.match(playback, /asset\.archive_provider = 'r2_owned'/);
  assert.match(playback, /upload\.archive_verification_status = 'verified'/);
  assert.match(playback, /asset\.kind = 'stream_source'/);
  assert.match(playback, /EXISTS \(\s*SELECT 1 FROM stream_direct_uploads direct/);
  assert.match(playback, /upload\.rights_confirmed = 1/);
  assert.doesNotMatch(playback, /upload\.public_release_confirmed = 1/);
  assert.match(channel, /END AS privatePlaybackReady/);
  assert.match(page, /const privatePlaybackReady = Boolean\(media\.privatePlaybackReady\)/);
  assert.doesNotMatch(page, /const privatePlaybackReady = Boolean\(media\.directStream\)/);
});

test("distribution planning requires a ready signed Stream asset for an R2 archive", async () => {
  const [channel, plans] = await Promise.all([
    read("../app/api/brand-studio/channels/[slug]/route.ts"),
    read("../app/api/brand-studio/channels/[slug]/plans/route.ts"),
  ]);

  assert.match(channel, /ma\.stream_access_policy = 'signed_required'/);
  assert.match(channel, /mpj\.status = 'ready'/);
  assert.match(channel, /ocmp\.playback_status = 'stream_ready'/);
  assert.match(channel, /length\(lower\(ma\.sha256\)\) = 64/);
  assert.match(channel, /length\(lower\(mu\.integrity_manifest_sha256\)\) = 64/);
  assert.match(plans, /const streamReady =/);
  assert.match(plans, /media\.streamAccessPolicy === "signed_required"/);
  assert.match(plans, /media\.processingStatus === "ready"/);
  assert.match(plans, /media\.playbackStatus === "stream_ready"/);
  assert.match(plans, /streamReady &&\s*\(archiveCustodyReady \|\| providerCustodyReady\)/);
  assert.match(plans, /Boolean\(media\.publicReleaseConfirmed\)/);
});

test("rights revisions revoke any earlier owner public approval", async () => {
  const rights = await read("../app/api/studio/media-uploads/[uploadId]/rights/route.ts");

  assert.match(rights, /SET public_approved_at = NULL, public_approved_by = NULL/);
  assert.match(rights, /release_version = release_version \+ 1/);
  assert.match(rights, /publicApprovalRevoked: Boolean\(record\.publicApprovedAt\)/);
});

test("direct Stream reconciliation is editor-gated and recovers only complete transfers", async () => {
  const reconcile = await read("../app/api/brand-studio/channels/[slug]/stream-uploads/[uploadId]/reconcile/route.ts");

  assert.match(reconcile, /requireBrandMediaUpload\(request, uploadId, "brand_editor"/);
  assert.match(reconcile, /upload\.status IN \('initiated', 'uploading', 'processing', 'complete', 'processing_failed'\)/);
  assert.match(reconcile, /direct\.status IN \('provisioned', 'transferring', 'processing', 'ready', 'provider_error'\)/);
  assert.match(reconcile, /getDirectStreamUploadProgress\(record\.uploadUrl\)/);
  assert.match(reconcile, /providerProgress\.offset !== providerProgress\.length/);
});
