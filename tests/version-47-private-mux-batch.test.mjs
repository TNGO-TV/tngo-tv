import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("private Mux preparation requires rights but never requires a public-release decision", async () => {
  const [rights, verifyArchive, complete, submit, source] = await Promise.all([
    read("../app/api/studio/media-uploads/[uploadId]/rights/route.ts"),
    read("../app/api/studio/media-uploads/[uploadId]/verify-archive/route.ts"),
    read("../app/api/studio/media-uploads/[uploadId]/complete/route.ts"),
    read("../app/api/studio/media-processing/[jobId]/submit/route.ts"),
    read("../app/api/internal/asset-source/[assetId]/route.ts"),
  ]);

  assert.match(
    rights,
    /const rightsReady =\s*payload\.rightsConfirmed &&\s*new Set\(\["none", "owned", "licensed"\]\)\.has\(musicRightsStatus\)/,
  );
  assert.match(rights, /publicReleaseConfirmed: payload\.publicReleaseConfirmed/);
  assert.match(rights, /automatic_publish = 0/);
  assert.match(rights, /automatic_syndication = 0/);
  assert.match(
    verifyArchive,
    /const rightsReady =\s*Boolean\(upload\.rightsConfirmed\) &&\s*new Set\(\["none", "owned", "licensed"\]\)\.has\(upload\.musicRightsStatus\)/,
  );
  assert.match(
    complete,
    /const rightsReady =\s*Boolean\(upload\.rightsConfirmed\) &&\s*new Set\(\["none", "owned", "licensed"\]\)\.has\(upload\.musicRightsStatus\)/,
  );
  assert.match(submit, /!job\.rightsConfirmed/);
  assert.match(submit, /\["none", "owned", "licensed"\]/);
  assert.doesNotMatch(submit, /job\.publicReleaseConfirmed/);
  assert.match(source, /mu\.rights_confirmed = 1/);
  assert.doesNotMatch(source, /mu\.public_release_confirmed = 1/);
});

test("public Mux discovery and playback remain explicitly release-gated", async () => {
  const [library, playback, release] = await Promise.all([
    read("../app/api/v1/channels/[slug]/official-media/route.ts"),
    read("../app/api/v1/official-channel-media/[itemId]/playback/route.ts"),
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

test("authenticated brand playback plays the verified R2 master through signed Mux only", async () => {
  const [playback, channel, page] = await Promise.all([
    read("../app/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback/route.ts"),
    read("../app/api/brand-studio/channels/[slug]/route.ts"),
    read("../app/brand-studio/studio-app.tsx"),
  ]);

  assert.match(playback, /asset\.kind='video_master'/);
  assert.match(playback, /asset\.archive_provider='r2_owned'/);
  assert.match(playback, /upload\.archive_verification_status='verified'/);
  assert.match(playback, /asset\.video_provider='mux'/);
  assert.match(playback, /mux\.playback_policy='signed'/);
  assert.match(playback, /upload\.rights_confirmed=1/);
  assert.doesNotMatch(playback, /public_release_confirmed=1|stream_direct_uploads|stream_source/);
  assert.match(channel, /END AS privatePlaybackReady/);
  assert.match(page, /const privatePlaybackReady = Boolean\(media\.privatePlaybackReady\)/);
});

test("distribution planning requires a ready signed Mux asset for an R2 archive", async () => {
  const [channel, plans] = await Promise.all([
    read("../app/api/brand-studio/channels/[slug]/route.ts"),
    read("../app/api/brand-studio/channels/[slug]/plans/route.ts"),
  ]);

  assert.match(channel, /ma\.stream_access_policy='signed_required'/);
  assert.match(channel, /ocmp\.playback_status='stream_ready' AND ocmp\.source_kind='mux'/);
  assert.match(channel, /mux\.status='ready' AND mux\.playback_policy='signed'/);
  assert.match(channel, /length\(lower\(ma\.sha256\)\)=64/);
  assert.match(channel, /length\(lower\(mu\.integrity_manifest_sha256\)\)=64/);
  assert.match(plans, /const playbackReady =/);
  assert.match(plans, /media\.videoProvider === "mux"/);
  assert.match(plans, /media\.streamAccessPolicy === "signed_required"/);
  assert.match(plans, /media\.processingStatus === "ready"/);
  assert.match(plans, /media\.playbackStatus === "stream_ready"/);
  assert.match(plans, /playbackReady &&\s*archiveCustodyReady &&/);
  assert.doesNotMatch(plans, /stream_direct_uploads|cloudflare_stream/);
  assert.match(plans, /Boolean\(media\.publicReleaseConfirmed\)/);
});

test("rights revisions revoke any earlier owner public approval", async () => {
  const rights = await read("../app/api/studio/media-uploads/[uploadId]/rights/route.ts");

  assert.match(rights, /SET public_approved_at = NULL, public_approved_by = NULL/);
  assert.match(rights, /release_version = release_version \+ 1/);
  assert.match(rights, /publicApprovalRevoked: Boolean\(record\.publicApprovedAt\)/);
});
