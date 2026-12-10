import assert from "node:assert/strict";
import test from "node:test";
import { insert } from "./helpers/studios-fixture.mjs";
import { payCreatorChannel } from "./support/creator-paid-subscription-fixture.mjs";
import {
  createCombinedInvitationJourney,
  responseBody as body,
} from "./support/combined-journey-fixture.mjs";

function privateSnapshot(f) {
  return Object.fromEntries(
    [
      "courses",
      "programmes",
      "episodes",
      "enrolments",
      "lesson_annotations",
      "lesson_resume",
      "lesson_progress",
      "academy_d1_checkouts",
      "official_channel_media",
    ].map((table) => [table, f.raw.prepare(`SELECT * FROM ${table}`).all()]),
  );
}

test("one migrated database and actual account context connect private review and operations", async (t) => {
  const f = createCombinedInvitationJourney(t);

  await t.test(
    "genuine creator workspace keeps review revisions private and denies revoked membership",
    async () => {
      const mediaId = `journey_creator_media_${crypto.randomUUID()}`;
      const asset = `${mediaId}_asset`;
      assert.equal(
        f.raw.prepare("SELECT channel_type FROM channels WHERE id='journey_creator'").get()
          .channel_type,
        "creator",
      );
      insert(f.raw, "media_assets", {
        id: asset,
        organization_id: "org_tngo",
        kind: "video_master",
        status: "ready",
        archive_provider: "r2_owned",
        video_provider: "mux",
        provider_asset_id: "MuxJourneyAsset000000000000",
        stream_access_policy: "signed_required",
        sha256: "b".repeat(64),
      });
      insert(f.raw, "official_channel_media", {
        id: mediaId,
        organization_id: "org_tngo",
        channel_id: "journey_creator",
        title: "Private creator source",
        description: "Explicit synthetic source fixture",
        media_kind: "video",
        mime_type: "video/mp4",
        source_provider: "google_drive",
        source_file_id: mediaId,
        archive_asset_id: asset,
        inclusion_status: "included_private",
        release_status: "draft_only",
        automatic_publish: 0,
        automatic_syndication: 0,
      });
      insert(f.raw, "media_uploads", {
        id: `${mediaId}_upload`,
        organization_id: "org_tngo",
        channel_id: "journey_creator",
        asset_id: asset,
        target_media_id: mediaId,
        rights_confirmed: 1,
        public_release_confirmed: 1,
        rights_owner: "Synthetic creator",
        music_rights_status: "owned",
        status: "archive_validated",
        archive_verification_status: "verified",
        archive_verified_at: "2026-10-07T00:00:00Z",
        provider_upload_id: `provider_${mediaId}`,
        storage_key: `private/${mediaId}`,
        idempotency_key: mediaId,
      });
      insert(f.raw, "media_processing_jobs", {
        id: `${mediaId}_job`,
        organization_id: "org_tngo",
        asset_id: asset,
        job_type: "adaptive_package",
        provider: "mux",
        status: "ready",
      });
      insert(f.raw, "official_channel_media_playback", {
        media_id: mediaId,
        playback_status: "stream_ready",
        source_kind: "mux",
      });
      insert(f.raw, "media_asset_mux_playback", {
        asset_id: asset,
        organization_id: "org_tngo",
        mux_asset_id: "MuxJourneyAsset000000000000",
        playback_id: "pMuxJourneyAsset000000000000",
        playback_policy: "signed",
        status: "ready",
      });
      insert(f.raw, "media_asset_video_metadata", {
        asset_id: asset,
        organization_id: "org_tngo",
        provider_asset_id: "MuxJourneyAsset000000000000",
        width: 1920,
        height: 1080,
        duration_ms: 30000,
        verified_at: "2026-10-07T00:00:00Z",
      });
      const before = f.raw.prepare("SELECT * FROM official_channel_media WHERE id=?").get(mediaId);
      const collection = "app/api/brand-studio/channels/[slug]/submissions/route.ts";
      const detail = "app/api/brand-studio/channels/[slug]/submissions/[submissionId]/route.ts";
      let item = (
        await body(
          await f.call("creator", collection, "POST", { mediaId }, { slug: "journey-creator" }),
          201,
        )
      ).item;
      const patch = async (role, action, fields = {}, status = 200) =>
        body(
          await f.call(
            role,
            detail,
            "PATCH",
            { action, version: item.version, ...fields },
            { slug: "journey-creator", submissionId: item.id },
          ),
          status,
        );
      item = (
        await patch("creator", "save", {
          title: "First exact creator cut",
          captionStatus: "provided",
          captionText: "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nSynthetic captions.",
          sponsorReadsDeclared: true,
        })
      ).item;
      await patch("creator", "submit", {}, 402);
      payCreatorChannel(f.raw, "journey_creator");
      item = (await patch("creator", "submit")).item;
      await patch("creator", "clear", {}, 403);
      item = (await patch("owner", "clear", { sponsorReadsChecked: true })).item;
      assert.equal(item.status, "approved");
      const approved = f.raw
        .prepare("SELECT * FROM creator_submission_revisions WHERE submission_id=? AND revision=?")
        .get(item.id, item.submittedRevision);
      const approval = f.raw
        .prepare(
          "SELECT * FROM creator_submission_events WHERE submission_id=? AND action='approved'",
        )
        .get(item.id);
      item = (
        await patch("creator", "save", {
          title: "A later private cut",
          revisionNotes: "New draft after review",
        })
      ).item;
      assert.equal(item.status, "draft");
      assert.equal(item.submittedSnapshot.title, "First exact creator cut");
      assert.deepEqual(
        f.raw
          .prepare(
            "SELECT * FROM creator_submission_revisions WHERE submission_id=? AND revision=?",
          )
          .get(item.id, approved.revision),
        approved,
      );
      assert.deepEqual(
        f.raw
          .prepare(
            "SELECT * FROM creator_submission_events WHERE submission_id=? AND action='approved'",
          )
          .get(item.id),
        approval,
      );
      const newRevision = f.raw
        .prepare(
          "SELECT content_sha256 FROM creator_submission_revisions WHERE submission_id=? AND revision=?",
        )
        .get(item.id, item.draftRevision);
      assert.notEqual(newRevision.content_sha256, approved.content_sha256);
      assert.deepEqual(
        f.raw.prepare("SELECT * FROM official_channel_media WHERE id=?").get(mediaId),
        before,
      );
      assert.equal(
        f.raw
          .prepare(
            "SELECT count(*) AS n FROM official_channel_media_editorial_versions WHERE media_id=?",
          )
          .get(mediaId).n,
        0,
      );
      const counts = () =>
        [
          "creator_submissions",
          "creator_submission_revisions",
          "creator_submission_events",
          "channel_audit_events",
        ].map((table) => f.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n);
      const beforeDenied = counts();
      f.raw
        .prepare(
          "UPDATE channel_memberships SET status='revoked',revoked_by=?,revoked_at=?,revocation_reason='Synthetic access withdrawal',version=version+1 WHERE id='journey_member_creator'",
        )
        .run(f.users.owner.email, new Date().toISOString());
      await patch("creator", "save", { title: "Revoked writer" }, 403);
      assert.deepEqual(counts(), beforeDenied);
      const ownerList = await body(
        await f.call("owner", collection, "GET", undefined, { slug: "journey-creator" }),
      );
      assert.equal(ownerList.items[0].id, item.id);
    },
  );

  await t.test("historical newsletter replay preserves opt-out", async () => {
    const native = privateSnapshot(f);

    const newsletter = "app/api/v1/newsletter-preferences/route.ts";
    const initial = await body(await f.call("learner", newsletter));
    const subscribe = {
      preferenceScope: initial.preferenceScope,
      expectedVersion: initial.version,
      subscribed: true,
      consentConfirmed: true,
    };
    const subscribed = await body(
      await f.call("learner", newsletter, "POST", subscribe, {}, "combined-subscribe-A"),
      201,
    );
    const current = await body(await f.call("learner", newsletter));
    await body(
      await f.call(
        "learner",
        newsletter,
        "POST",
        {
          preferenceScope: current.preferenceScope,
          expectedVersion: current.version,
          subscribed: false,
          consentConfirmed: false,
        },
        {},
        "combined-unsubscribe-B",
      ),
      201,
    );
    const receiptCounts = [
      "newsletter_preferences",
      "newsletter_preference_receipts",
      "audit_events",
    ].map((table) => f.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n);
    assert.deepEqual(
      await body(
        await f.call("learner", newsletter, "POST", subscribe, {}, "combined-subscribe-A"),
      ),
      { ...subscribed, replayed: true },
    );
    assert.equal((await body(await f.call("learner", newsletter))).subscribed, false);
    assert.deepEqual(
      ["newsletter_preferences", "newsletter_preference_receipts", "audit_events"].map(
        (table) => f.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n,
      ),
      receiptCounts,
    );
    assert.deepEqual(
      privateSnapshot(f),
      native,
      "Consent changes preserve native learning and publication",
    );

    assert.deepEqual(f.raw.prepare("PRAGMA foreign_key_check").all(), []);
    assert.equal(f.network.length, 0);
  });
});
