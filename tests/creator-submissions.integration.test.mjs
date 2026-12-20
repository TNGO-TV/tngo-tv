import { asCustomer, getCustomerContext } from "./helpers/customer-context.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { insert, load } from "./helpers/studios-fixture.mjs";
import { payCreatorChannel } from "./support/creator-paid-subscription-fixture.mjs";
const sponsorReadsDomain = await load("lib/domain/sponsor-reads.ts");

const vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nPrivate fixture captions.";
async function fixture(t, { channelType = "manufacturer", paid = true } = {}) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((name) => /^\d.*\.sql$/.test(name))
    .sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGO",
        kind: "platform",
      });
  }
  const channel =
    channelType === "creator"
      ? { id: "member_creator_channel", slug: "member-creator-channel" }
      : raw.prepare("SELECT id,slug FROM channels WHERE slug='pof-usa'").get();
  const other = raw.prepare("SELECT id,slug FROM channels WHERE slug='hardy-rifles'").get();
  insert(raw, "organization_memberships", {
    id: "fixture_owner",
    account_user_id: "account_owner",
    organization_id: "org_tngo",
    user_email: "owner@fixture.test",
    role: "owner",
    status: "active",
  });
  if (channelType === "creator") {
    insert(raw, "channels", {
      ...channel,
      organization_id: "org_tngo",
      name: "Member Creator Channel",
      channel_type: "creator",
      verification_status: "pending",
      publishing_status: "draft",
    });
    insert(raw, "channel_studio_workspaces", {
      channel_id: channel.id,
      organization_id: "org_tngo",
      status: "active",
      terms_version: "fixture_terms",
      created_by: "owner@fixture.test",
      updated_by: "owner@fixture.test",
    });
    if (paid) payCreatorChannel(raw, channel.id);
  }
  for (const role of ["brand_viewer", "brand_editor", "brand_admin"]) {
    insert(raw, "channel_invitations", {
      id: `invite_${role}`,
      organization_id: "org_tngo",
      channel_id: channel.id,
      invited_email: `${role}@fixture.test`,
      role,
      token_sha256: role.padEnd(64, "a"),
      status: "accepted",
      accepted_by: `${role}@fixture.test`,
      accepted_at: "2026-10-07T00:00:00Z",
    });
    insert(raw, "channel_memberships", {
      id: `member_${role}`,
      organization_id: "org_tngo",
      channel_id: channel.id,
      user_email: `${role}@fixture.test`,
      account_user_id: `account_${role}`,
      role,
      status: "active",
      invitation_id: `invite_${role}`,
      activated_by: "owner@fixture.test",
      activated_at: "2026-10-07T00:00:00Z",
    });
  }
  let beforeBatch,
    queryCount = 0;
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return {
        success: true,
        meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) },
      };
    }
  }
  let tail = Promise.resolve();
  const db = {
    prepare: (sql) => {
      queryCount++;
      return new Statement(sql);
    },
    batch(statements) {
      const task = tail.then(async () => {
        if (beforeBatch) {
          const hook = beforeBatch;
          beforeBatch = null;
          hook();
        }
        raw.exec("BEGIN IMMEDIATE");
        try {
          const results = [];
          for (const statement of statements) results.push(await statement.run());
          raw.exec("COMMIT");
          return results;
        } catch (e) {
          raw.exec("ROLLBACK");
          throw e;
        }
      });
      tail = task.catch(() => {});
      return task;
    },
  };
  const deps = {
    getD1: () => db,
    getCustomerContext,
    ownerIdentityAllowed: (actor) => actor === "owner@fixture.test",
  };
  Object.assign(
    deps,
    await load("lib/server/crypto.ts", deps),
    await load("lib/server/request.ts", deps),
  );
  Object.assign(deps, await load("lib/server/brand-studio.ts", deps));
  Object.assign(deps, await load("lib/server/creator-entitlement.ts", deps));
  Object.assign(deps, await load("lib/domain/content-check.ts", deps));
  Object.assign(
    deps,
    await load("lib/server/creator-submissions.ts", { ...deps, ...sponsorReadsDomain, env: {} }),
  );
  const collection = await load("app/api/brand-studio/channels/[slug]/submissions/route.ts", deps);
  const detail = await load(
    "app/api/brand-studio/channels/[slug]/submissions/[submissionId]/route.ts",
    deps,
  );
  const send = async (method, payload = {}, options = {}) => {
    const role = options.role ?? "brand_editor",
      slug = options.slug ?? channel.slug;
    const headers = {
      "content-type": "application/json",
      origin: options.origin ?? "https://fixture.test",
    };
    const request = new Request(
      `https://fixture.test/api/brand-studio/channels/${slug}/submissions`,
      { method, headers, ...(method === "GET" ? {} : { body: JSON.stringify(payload) }) },
    );
    const response = await asCustomer(
      role === "anonymous" ? null : role + "@fixture.test",
      options.accountUserId ?? "account_" + role,
      () =>
        method === "PATCH"
          ? detail.PATCH(request, { params: Promise.resolve({ slug, submissionId: options.id }) })
          : collection[method](request, { params: Promise.resolve({ slug }) }),
      role === "owner",
    );
    return { response, data: await response.json() };
  };
  function media(
    id = "film",
    target = channel,
    { ready = true, rights = true, live = false } = {},
  ) {
    const muxId = (raw.prepare("SELECT count(*) AS n FROM media_assets").get().n + 1)
      .toString(16)
      .padStart(32, "0");
    insert(raw, "media_assets", {
      id: `${id}_asset`,
      organization_id: "org_tngo",
      kind: "video_master",
      status: ready ? "ready" : "processing",
      archive_provider: "r2_owned",
      video_provider: "mux",
      provider_asset_id: muxId,
      stream_access_policy: "signed_required",
      sha256: "b".repeat(64),
    });
    insert(raw, "official_channel_media", {
      id,
      organization_id: "org_tngo",
      channel_id: target.id,
      title: `${id} source.mp4`,
      description: "Source description",
      media_kind: "video",
      mime_type: "video/mp4",
      source_provider: "google_drive",
      source_file_id: id,
      archive_asset_id: `${id}_asset`,
      inclusion_status: live ? "included_public" : "included_private",
      release_status: live ? "public_preview" : "draft_only",
      public_approved_at: live ? "2026-10-07T00:00:00Z" : null,
    });
    insert(raw, "media_uploads", {
      id: `${id}_upload`,
      organization_id: "org_tngo",
      channel_id: target.id,
      asset_id: `${id}_asset`,
      target_media_id: id,
      rights_confirmed: rights ? 1 : 0,
      public_release_confirmed: 1,
      rights_owner: "Fixture rights owner",
      music_rights_status: rights ? "owned" : "unconfirmed",
      status: "archive_validated",
      archive_verification_status: "verified",
      archive_verified_at: "2026-10-07T00:00:00Z",
      provider_upload_id: `provider_${id}`,
      storage_key: `private/${id}`,
      idempotency_key: id,
    });
    insert(raw, "media_processing_jobs", {
      id: `${id}_job`,
      organization_id: "org_tngo",
      asset_id: `${id}_asset`,
      job_type: "adaptive_package",
      provider: "mux",
      status: ready ? "ready" : "provider_error",
    });
    insert(raw, "official_channel_media_playback", {
      media_id: id,
      playback_status: "stream_ready",
      source_kind: "mux",
    });
    insert(raw, "media_asset_mux_playback", {
      asset_id: `${id}_asset`,
      organization_id: "org_tngo",
      mux_asset_id: muxId,
      playback_id: `p${muxId}`,
      playback_policy: "signed",
      status: ready ? "ready" : "preparing",
    });
    insert(raw, "media_asset_video_metadata", {
      asset_id: `${id}_asset`,
      organization_id: "org_tngo",
      provider_asset_id: muxId,
      width: 1920,
      height: 1080,
      duration_ms: 30000,
      verified_at: "2026-10-07T00:00:00Z",
    });
    return id;
  }
  const create = async (id = "film") => {
    const result = await send("POST", { mediaId: id });
    assert.equal(result.response.status, 201, JSON.stringify(result.data));
    return result.data.item;
  };
  // Creator videos also answer the sponsor-read question, and the review confirms the marks.
  const patch = async (item, action, fields = {}, options = {}) =>
    send(
      "PATCH",
      {
        action,
        version: item.version,
        ...(action === "clear" && item.sponsorReadsRequired ? { sponsorReadsChecked: true } : {}),
        ...fields,
      },
      { id: item.id, ...options },
    );
  const save = async (item, fields = {}) => {
    const result = await patch(item, "save", {
      captionStatus: "provided",
      captionText: vtt,
      ...(item.sponsorReadsRequired ? { sponsorReadsDeclared: true } : {}),
      ...fields,
    });
    assert.equal(result.response.status, 200, JSON.stringify(result.data));
    return result.data.item;
  };
  return {
    raw,
    db,
    deps,
    channel,
    other,
    send,
    media,
    create,
    patch,
    save,
    beforeBatch: (fn) => {
      beforeBatch = fn;
    },
    queryCount: () => queryCount,
  };
}

test("manufacturer private submission revisions preserve immutable snapshots and existing live media", async (t) => {
  const f = await fixture(t);
  f.media("film", f.channel, { live: true });
  const before = f.raw.prepare("SELECT * FROM official_channel_media WHERE id='film'").get();
  let item = await f.create();
  assert.deepEqual(
    item.history.map((event) => [event.action, event.revision]),
    [["created", 1]],
  );
  assert.equal(item.historyTruncated, false);
  assert.equal(item.title, "film source.mp4");
  assert.equal(item.captionStatus, "missing");
  assert.equal(item.readiness.playbackReady, true);
  assert.equal(item.readiness.rightsReady, true);
  assert.equal(item.readiness.readyToSubmit, false);
  item = await f.save(item, { title: "First private title", revisionNotes: "First cut" });
  let result = await f.patch(item, "submit");
  assert.equal(result.response.status, 200);
  item = result.data.item;
  assert.equal(item.status, "submitted");
  assert.equal(item.submittedSnapshot.title, "First private title");
  assert.equal(item.submittedRevision, 2);
  assert.equal((await f.patch(item, "save", { title: "Hidden edit" })).response.status, 409);
  assert.equal((await f.patch(item, "clear")).response.status, 403);
  assert.equal((await f.patch(item, "remove", {}, { role: "owner" })).response.status, 400);
  result = await f.patch(
    item,
    "remove",
    { reviewNote: "Shorten the introduction." },
    { role: "owner" },
  );
  assert.equal(result.response.status, 200);
  item = result.data.item;
  assert.equal(
    (await f.patch(item, "submit")).response.status,
    409,
    "same reviewed revision cannot be resubmitted",
  );
  item = await f.save(item, {
    title: "Second private title",
    revisionNotes: "Introduction shortened",
  });
  assert.equal(
    item.submittedSnapshot.title,
    "First private title",
    "working copy does not replace submitted snapshot",
  );
  result = await f.patch(item, "submit");
  assert.equal(result.response.status, 200);
  item = result.data.item;
  result = await f.patch(
    item,
    "clear",
    { reviewNote: "Ready for separate release review." },
    { role: "owner" },
  );
  assert.equal(result.response.status, 200);
  item = result.data.item;
  assert.equal(item.status, "approved");
  assert.equal(item.readiness.readyForRelease, true);
  assert.deepEqual(
    item.history.map((event) => [event.action, event.revision]),
    [
      ["created", 1],
      ["saved", 2],
      ["submitted", 2],
      ["changes_requested", 2],
      ["saved", 3],
      ["submitted", 3],
      ["approved", 3],
    ],
  );
  assert.deepEqual(
    item.history.map((event) => event.note),
    [
      "",
      "First cut",
      "",
      "Shorten the introduction.",
      "Introduction shortened",
      "",
      "Ready for separate release review.",
    ],
  );
  for (const event of item.history)
    assert.deepEqual(Object.keys(event).sort(), ["action", "id", "note", "occurredAt", "revision"]);
  assert.deepEqual(
    f.raw.prepare("SELECT * FROM official_channel_media WHERE id='film'").get(),
    before,
  );
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) AS n FROM official_channel_media_editorial_versions WHERE media_id='film'",
      )
      .get().n,
    0,
  );
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM creator_submission_events").get().n, 4);
  assert.throws(
    () => f.raw.exec("UPDATE creator_submission_revisions SET title='rewrite'"),
    /immutable/,
  );
  assert.throws(() => f.raw.exec("DELETE FROM creator_submission_events"), /immutable/);
  const list = await f.send("GET");
  assert.equal(list.response.headers.get("cache-control"), "private, no-store");
  assert.equal(list.data.items[0].id, item.id);
  assert.deepEqual(list.data.items[0].history, item.history);
  assert.ok(
    !JSON.stringify(list.data).includes("providerAssetId"),
    "internal media identity not exposed",
  );
});

test("actual creator membership rejects viewers, cross-channel access, mismatched accounts and cross-origin mutations", async (t) => {
  const f = await fixture(t, { channelType: "creator" });
  f.media();
  f.media("other", f.other);
  for (const options of [
    { role: "brand_viewer" },
    { role: "anonymous" },
    { origin: "https://attacker.test" },
    { slug: f.other.slug },
    { accountUserId: "another_account" },
  ]) {
    const result = await f.send("POST", { mediaId: "film" }, options);
    assert.ok([401, 403].includes(result.response.status), JSON.stringify(result));
  }
  assert.equal((await f.send("POST", { mediaId: "other" })).response.status, 404);
  assert.equal((await f.send("GET", {}, { slug: f.other.slug })).response.status, 403);
  const item = await f.create();
  assert.equal(
    (await f.patch(item, "save", { title: "No" }, { role: "brand_viewer" })).response.status,
    403,
  );
  assert.equal(
    (await f.patch(item, "save", { title: "No" }, { slug: f.other.slug, role: "owner" })).response
      .status,
    404,
  );
  assert.equal((await f.send("GET", {}, { role: "brand_viewer" })).data.items.length, 1);
  assert.equal((await f.send("POST", { mediaId: "film" })).response.status, 409);
});

test("concurrent edits yield one revision and one conflict, with no stray audit or partial write", async (t) => {
  const f = await fixture(t);
  f.media();
  const item = await f.create();
  const results = await Promise.all([
    f.patch(item, "save", { title: "Editor A" }),
    f.patch(item, "save", { title: "Editor B" }),
  ]);
  assert.deepEqual(results.map((r) => r.response.status).sort(), [200, 409]);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM creator_submission_revisions").get().n, 2);
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) AS n FROM channel_audit_events WHERE entity_type='creator_submission'",
      )
      .get().n,
    2,
  );
  const current = results.find((r) => r.response.status === 200).data.item;
  assert.equal(
    (await f.patch(current, "save")).response.status,
    409,
    "empty saves cannot create a new review revision",
  );
  f.raw.exec(
    "CREATE TRIGGER fail_creator_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action='creator_submission.save' BEGIN SELECT RAISE(ABORT,'fixture failure'); END;",
  );
  assert.equal((await f.patch(current, "save", { title: "Rolled back" })).response.status, 500);
  assert.equal(
    f.raw.prepare("SELECT version FROM creator_submissions").get().version,
    current.version,
  );
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM creator_submission_revisions").get().n, 2);
  assert.deepEqual(
    (await f.send("GET")).data.items[0].history,
    current.history,
    "failed save cannot appear in history",
  );
});

test("caption validation and rights/playback readiness prevent unready submissions", async (t) => {
  const f = await fixture(t);
  f.media("film", f.channel, { ready: false, rights: false });
  let item = await f.create();
  for (const captionText of [
    "text only",
    "WEBVTT",
    "WEBVTT\n\n00:00:04.000 --> 00:00:02.000\nReversed",
    "WEBVTT\n\n00:70.000 --> 00:80.000\nInvalid",
  ]) {
    assert.equal(
      (await f.patch(item, "save", { captionStatus: "provided", captionText })).response.status,
      400,
    );
  }
  assert.equal(
    (await f.patch(item, "save", { captionStatus: "not_required", captionReason: "" })).response
      .status,
    400,
  );
  assert.equal(
    (
      await f.patch(item, "save", {
        captionStatus: "provided",
        captionText: "WEBVTT\n\n00:00.000 --> 00:01.000\n" + "é".repeat(26000),
      })
    ).response.status,
    400,
  );
  assert.equal((await f.patch(item, "save", { synopsis: "x".repeat(90000) })).response.status, 413);
  item = await f.save(item, {
    captionStatus: "not_required",
    captionReason: "No speech or meaningful audio.",
  });
  assert.equal(item.captionText, "");
  assert.equal(item.readiness.captionsReady, true);
  assert.equal((await f.patch(item, "submit")).response.status, 409);
  f.raw.exec(
    "UPDATE media_assets SET status='ready'; UPDATE media_processing_jobs SET status='ready'; UPDATE media_asset_mux_playback SET status='ready';",
  );
  assert.equal(
    (await f.patch(item, "submit")).response.status,
    409,
    "rights are independently required",
  );
  f.raw.exec("UPDATE media_uploads SET rights_confirmed=1,music_rights_status='none';");
  const submitted = await f.patch(item, "submit");
  assert.equal(submitted.response.status, 200);
});

test("review binds exact submitted media/rights and submit rechecks readiness inside its transaction", async (t) => {
  const f = await fixture(t);
  f.media();
  let item = await f.save(await f.create());
  f.beforeBatch(() =>
    f.raw.exec("UPDATE media_processing_jobs SET status='provider_error' WHERE id='film_job'"),
  );
  assert.equal((await f.patch(item, "submit")).response.status, 409);
  assert.equal(f.raw.prepare("SELECT status FROM creator_submissions").get().status, "draft");
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM creator_submission_events").get().n, 0);
  f.raw.exec("UPDATE media_processing_jobs SET status='ready' WHERE id='film_job'");
  item = (await f.patch(item, "submit")).data.item;
  f.raw.exec("UPDATE media_uploads SET rights_owner='Another rights owner' WHERE id='film_upload'");
  assert.equal((await f.patch(item, "clear", {}, { role: "owner" })).response.status, 409);
  assert.equal((await f.send("GET")).data.items[0].readiness.submittedMediaMatches, false);
  f.raw.exec("UPDATE media_uploads SET rights_owner='Fixture rights owner' WHERE id='film_upload'");
  f.beforeBatch(() =>
    f.raw.exec(
      "UPDATE media_assets SET provider_asset_id='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' WHERE id='film_asset'",
    ),
  );
  assert.equal((await f.patch(item, "clear", {}, { role: "owner" })).response.status, 409);
  assert.equal(f.raw.prepare("SELECT status FROM creator_submissions").get().status, "submitted");
  assert.equal(
    (
      await f.patch(
        item,
        "remove",
        { reviewNote: "Reconfirm the replacement asset." },
        { role: "owner" },
      )
    ).response.status,
    200,
  );
});

test("public release consent is separate from private submission and cannot change beneath review", async (t) => {
  const f = await fixture(t);
  f.media();
  f.raw.exec("UPDATE media_uploads SET public_release_confirmed=0 WHERE id='film_upload'");
  let item = await f.save(await f.create());
  assert.equal(item.readiness.readyToSubmit, true);
  assert.equal(item.readiness.releaseConsentReady, false);
  item = (await f.patch(item, "submit")).data.item;
  assert.equal((await f.patch(item, "clear", {}, { role: "owner" })).response.status, 409);
  f.raw.exec("UPDATE media_uploads SET public_release_confirmed=1 WHERE id='film_upload'");
  assert.equal(
    (await f.patch(item, "clear", {}, { role: "owner" })).response.status,
    409,
    "changed consent needs a fresh submitted snapshot",
  );
  item = (
    await f.patch(
      item,
      "remove",
      { reviewNote: "Public release consent was updated. Submit a fresh revision." },
      { role: "owner" },
    )
  ).data.item;
  item = await f.save(item, { revisionNotes: "Public release consent now recorded." });
  item = (await f.patch(item, "submit")).data.item;
  assert.equal((await f.patch(item, "clear", {}, { role: "owner" })).response.status, 200);
});

test("unknown or action-inappropriate fields cannot assign authority and exact-asset uploads remain unique", async (t) => {
  const f = await fixture(t);
  f.media();
  assert.equal(
    (await f.send("POST", { mediaId: "film", status: "approved" })).response.status,
    400,
  );
  const item = await f.create();
  for (const field of [
    "mediaId",
    "organizationId",
    "channelId",
    "status",
    "submittedRevision",
    "reviewNote",
  ]) {
    assert.equal(
      (await f.patch(item, "save", { [field]: "injected", title: "Modified" })).response.status,
      400,
      field,
    );
  }
  assert.equal((await f.patch(item, "submit", { title: "Sneaky edit" })).response.status, 400);
  const upload = f.raw.prepare("SELECT * FROM media_uploads WHERE id='film_upload'").get();
  assert.throws(
    () =>
      insert(f.raw, "media_uploads", {
        ...upload,
        id: "duplicate_upload",
        provider_upload_id: "duplicate_provider",
        storage_key: "private/duplicate",
        idempotency_key: "duplicate",
        status: "complete",
      }),
    /UNIQUE constraint failed: media_uploads.asset_id/,
  );
  assert.equal(
    (await f.send("GET")).data.items.length,
    1,
    "one deterministic upload/readiness row per media asset",
  );
});

test("creator workspaces use private review packages without weakening manufacturer editorial authority", async (t) => {
  const f = await fixture(t);
  const creator = { id: "fixture_creator", slug: "fixture-creator" };
  insert(f.raw, "channels", {
    ...creator,
    organization_id: "org_tngo",
    name: "Fixture creator",
    channel_type: "creator",
    verification_status: "pending",
    publishing_status: "draft",
  });
  insert(f.raw, "channel_studio_workspaces", {
    channel_id: creator.id,
    organization_id: "org_tngo",
    status: "active",
    terms_version: "fixture_terms",
    created_by: "owner@fixture.test",
    updated_by: "owner@fixture.test",
  });
  f.media("creator_film", creator);
  const result = await f.send(
    "POST",
    { mediaId: "creator_film" },
    { slug: creator.slug, role: "owner" },
  );
  assert.equal(result.response.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.item.mediaId, "creator_film");
  assert.throws(
    () =>
      insert(f.raw, "official_channel_media_editorial_versions", {
        id: "unauthorized_editorial",
        media_id: "creator_film",
        version: 1,
        curated_title: "No public projection",
        channel_section: "Official films",
        card_artwork_path: "/brands/pof/media/placeholder.webp",
        status: "draft",
        created_by: "owner@fixture.test",
      }),
    /editorial/,
  );
  assert.equal((await f.send("GET")).data.items.length, 0, "brand queue cannot see creator drafts");
});

test("actual creator member uploads private media, creates a draft and completes revision review without public projection", async (t) => {
  const f = await fixture(t, { channelType: "creator" });
  const channelRow = f.raw
    .prepare("SELECT channel_type,verification_status,publishing_status FROM channels WHERE id=?")
    .get(f.channel.id);
  assert.deepEqual(
    { ...channelRow },
    { channel_type: "creator", verification_status: "pending", publishing_status: "draft" },
  );
  const principal = await f.deps.brandStudioAccessForEmail(
    "brand_editor@fixture.test",
    "account_brand_editor",
  );
  assert.equal(principal.isOwner, false);
  assert.deepEqual(
    principal.channels.map((channel) => [channel.id, channel.channelType, channel.role]),
    [[f.channel.id, "creator", "brand_editor"]],
  );
  let provisioned = 0;
  const muxAssetId = "CreatorMuxAsset0001";
  const originalId = "original_00000000-0000-4000-8000-000000000009";
  const stamp = "2026-10-08T00:00:00Z";
  const originalKey = `originals/org_tngo/${originalId}/creator-original.mp4`;
  insert(f.raw, "media_original_uploads", {
    id: originalId,
    organization_id: "org_tngo",
    scope_kind: "channel",
    scope_id: f.channel.id,
    actor: "brand_admin@fixture.test",
    idempotency_key: "creator_acceptance_original",
    request_sha256: "c".repeat(64),
    filename: "creator-original.mp4",
    mime_type: "video/mp4",
    byte_size: 1024,
    client_fingerprint_sha256: "a".repeat(64),
    storage_key: originalKey,
    part_size: 8388608,
    total_parts: 1,
    status: "verified",
    object_etag: "original-etag",
    manifest_sha256: "d".repeat(64),
    verified_at: stamp,
    expires_at: "2026-10-15T00:00:00Z",
    created_at: stamp,
    updated_at: stamp,
  });
  insert(f.raw, "media_original_receipts", {
    original_id: originalId,
    organization_id: "org_tngo",
    scope_kind: "channel",
    scope_id: f.channel.id,
    actor: "brand_admin@fixture.test",
    storage_key: originalKey,
    object_etag: "original-etag",
    byte_size: 1024,
    filename: "creator-original.mp4",
    mime_type: "video/mp4",
    checksum_algorithm: "sha256_part_manifest_v1",
    checksum: "d".repeat(64),
    provenance: "authenticated_browser_original",
    verified_at: stamp,
  });
  const receipt = () =>
    f.raw.prepare("SELECT * FROM media_original_receipts WHERE original_id=?").get(originalId);
  const muxDeps = {
    ...f.deps,
    ...(await load("lib/domain/upload-standard.ts")),
    async requireOriginalReceipt(id, scope) {
      assert.equal(id, originalId);
      assert.equal(scope.id, f.channel.id);
      assert.equal(scope.actor, "brand_admin@fixture.test");
      return { ...receipt() };
    },
    signedOriginalSourceUrl: async (id, origin) =>
      new URL(`${origin}/api/internal/original-source/${id}?exp=1&sig=fixture`),
  };
  const muxUploads = await load("lib/server/studio-mux-uploads.ts", muxDeps);
  const provider = {
    async ingest(original, assetId) {
      assert.equal(original.originalId, originalId);
      provisioned++;
      return {
        id: muxAssetId,
        status: "preparing",
        passthrough: JSON.stringify({ assetId, originalId }),
      };
    },
    async asset(id) {
      return { id, status: "preparing" };
    },
  };
  const uploadRoute = await load("app/api/brand-studio/channels/[slug]/mux-uploads/route.ts", {
    ...muxDeps,
    ...muxUploads,
    env: { MUX_TOKEN_ID: "fixture", MUX_TOKEN_SECRET: "fixture" },
    muxPlaybackConfigured: () => true,
    createStudioMux: () => provider,
  });
  const uploadRequest = (format = "film") =>
    new Request(`https://fixture.test/api/brand-studio/channels/${f.channel.slug}/mux-uploads`, {
      method: "POST",
      headers: {
        origin: "https://fixture.test",
        "content-type": "application/json",
        "idempotency-key": "creator-acceptance-upload-1",
      },
      body: JSON.stringify({
        originalId,
        format,
        title: "Creator original film",
        synopsis: "A private creator submission.",
        rightsOwner: "Creator account",
        rightsConfirmed: true,
        publicReleaseConfirmed: true,
        musicRightsStatus: "owned",
        filename: "creator-original.mp4",
        byteSize: 1024,
        durationSeconds: 20,
        width: 1920,
        height: 1080,
      }),
    });
  const upload = (role, request = uploadRequest()) =>
    asCustomer(role + "@fixture.test", "account_" + role, () =>
      uploadRoute.POST(request, { params: Promise.resolve({ slug: f.channel.slug }) }),
    );
  assert.equal((await upload("brand_viewer")).status, 403);
  assert.equal(provisioned, 0, "viewer denial occurs before the provider");
  const mismatchResponse = await upload("brand_admin", uploadRequest("story"));
  assert.equal(mismatchResponse.status, 400);
  assert.match(JSON.stringify(await mismatchResponse.json()), /Stories must be exactly 9:16/);
  assert.equal(
    provisioned,
    0,
    "a Film submitted into the Story slot cannot reserve provider capacity",
  );
  // A creator-channel administrator may declare rights; a creator editor handles revisions.
  const response = await upload("brand_admin");
  const uploaded = await response.json();
  assert.equal(response.status, 201, JSON.stringify(uploaded));
  assert.equal(provisioned, 1);
  const { mediaId, assetId } = uploaded.upload;
  const mediaBefore = f.raw.prepare("SELECT * FROM official_channel_media WHERE id=?").get(mediaId);
  assert.equal(mediaBefore.source_provider, "tngo_portal");
  assert.equal(mediaBefore.channel_id, f.channel.id);
  assert.equal(mediaBefore.inclusion_status, "included_private");
  assert.equal(mediaBefore.release_status, "draft_only");
  assert.equal(mediaBefore.automatic_publish, 0);
  assert.equal(mediaBefore.automatic_syndication, 0);
  const libraryRoute = await load("app/api/brand-studio/channels/[slug]/route.ts", {
    ...f.deps,
    ...(await load("lib/server/distribution-readiness.ts")),
    ...(await load("lib/server/short-form-video.ts")),
    ...(await load("lib/server/brand-video-library.ts", f.deps)),
  });
  const libraryResponse = await asCustomer(
    "brand_editor@fixture.test",
    "account_brand_editor",
    () =>
      libraryRoute.GET(
        new Request(`https://fixture.test/api/brand-studio/channels/${f.channel.slug}`),
        { params: Promise.resolve({ slug: f.channel.slug }) },
      ),
  );
  assert.equal(libraryResponse.status, 200);
  const library = await libraryResponse.json();
  assert.equal(library.channel.channelType, "creator");
  assert.ok(
    library.media.some((media) => media.id === mediaId),
    "creator library supplies the uploaded media to the draft selector",
  );
  let item = await f.create(mediaId);
  assert.equal(item.status, "draft");
  assert.equal(item.readiness.playbackReady, false);
  item = await f.save(item, {
    title: "Creator first revision",
    revisionNotes: "Ready for editorial review",
  });
  assert.equal(
    (await f.patch(item, "submit")).response.status,
    409,
    "upload initiation does not imply ready playback",
  );
  // Local provider-completion fixture: the Mux webhook's effect on the exact IDs the real upload route created.
  f.raw.prepare("UPDATE media_assets SET status='ready' WHERE id=?").run(assetId);
  f.raw.prepare("UPDATE media_processing_jobs SET status='ready' WHERE asset_id=?").run(assetId);
  f.raw
    .prepare(
      "UPDATE official_channel_media_playback SET playback_status='stream_ready' WHERE media_id=?",
    )
    .run(mediaId);
  insert(f.raw, "media_asset_mux_playback", {
    asset_id: assetId,
    organization_id: "org_tngo",
    mux_asset_id: muxAssetId,
    playback_id: "CreatorMuxPlayback01",
    playback_policy: "signed",
    status: "ready",
  });
  insert(f.raw, "media_asset_video_metadata", {
    asset_id: assetId,
    organization_id: "org_tngo",
    provider_asset_id: muxAssetId,
    width: 1920,
    height: 1080,
    duration_ms: 20000,
    verified_at: stamp,
  });
  let result = await f.patch(item, "submit");
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  item = result.data.item;
  assert.equal(item.status, "submitted");
  assert.equal(item.submittedSnapshot.title, "Creator first revision");
  assert.equal(
    (await f.patch(item, "clear", {}, { role: "brand_admin" })).response.status,
    403,
    "creator channel admin is not an owner reviewer",
  );
  result = await f.patch(item, "remove", { reviewNote: "Shorten the opening." }, { role: "owner" });
  assert.equal(result.response.status, 200);
  item = result.data.item;
  assert.equal(
    (await f.patch(item, "submit")).response.status,
    409,
    "reviewed revision must be replaced before resubmission",
  );
  item = await f.save(item, {
    title: "Creator second revision",
    revisionNotes: "Opening shortened",
  });
  assert.equal(item.submittedSnapshot.title, "Creator first revision");
  item = (await f.patch(item, "submit")).data.item;
  result = await f.patch(
    item,
    "clear",
    { reviewNote: "Private revision reviewed." },
    { role: "owner" },
  );
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  item = result.data.item;
  assert.equal(item.status, "approved");
  assert.equal(item.readiness.readyForRelease, true);
  assert.deepEqual(
    item.history.map((event) => event.action),
    ["created", "saved", "submitted", "changes_requested", "saved", "submitted", "approved"],
  );
  assert.deepEqual((await f.send("GET")).data.items[0], item);
  assert.equal(
    (await f.send("GET", {}, { role: "owner", slug: f.other.slug })).data.items.length,
    0,
  );
  assert.deepEqual(
    f.raw.prepare("SELECT * FROM official_channel_media WHERE id=?").get(mediaId),
    mediaBefore,
    "review never publishes or rewrites media",
  );
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) AS n FROM official_channel_media_editorial_versions WHERE media_id=?",
      )
      .get(mediaId).n,
    0,
  );
  assert.deepEqual(
    {
      ...f.raw
        .prepare(
          "SELECT channel_type,verification_status,publishing_status FROM channels WHERE id=?",
        )
        .get(f.channel.id),
    },
    { ...channelRow },
  );
  assert.throws(
    () =>
      insert(f.raw, "official_channel_media_editorial_versions", {
        id: "creator_cannot_project",
        media_id: mediaId,
        version: 1,
        curated_title: "Blocked public projection",
        channel_section: "Official films",
        card_artwork_path: "/brands/pof/media/placeholder.webp",
        status: "draft",
        created_by: "owner@fixture.test",
      }),
    /editorial/,
  );
});

function submissionRows(raw) {
  return [
    "creator_submissions",
    "creator_submission_revisions",
    "creator_submission_events",
    "channel_audit_events",
  ].map((table) => raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());
}

test("actual creator workspace suspension denies create, draft saves, submission and both owner review actions", async (t) => {
  for (const action of ["create", "save", "submit", "clear", "remove"])
    await t.test(action, async (t) => {
      const f = await fixture(t, { channelType: "creator" });
      f.media();
      let item = action === "create" ? null : await f.save(await f.create());
      const review = ["clear", "remove"].includes(action);
      if (review) item = (await f.patch(item, "submit")).data.item;
      const before = submissionRows(f.raw);
      f.beforeBatch(() =>
        f.raw
          .prepare(
            "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?",
          )
          .run(f.channel.id),
      );
      const result =
        action === "create"
          ? await f.send("POST", { mediaId: "film" })
          : await f.patch(
              item,
              action,
              action === "save"
                ? { title: "Forbidden saved revision" }
                : review
                  ? { reviewNote: "Review should not persist." }
                  : {},
              { role: review ? "owner" : "brand_editor" },
            );
      assert.equal(
        result.response.status,
        action === "create" ? 403 : 409,
        JSON.stringify(result.data),
      );
      assert.equal(result.data.item, undefined, "access conflict must not return private history");
      assert.deepEqual(
        submissionRows(f.raw),
        before,
        "suspension must leave submission, snapshot, review receipt and audit unchanged",
      );
    });
});

test("actual creator membership revocation denies editor mutations and owner review without partial receipts", async (t) => {
  for (const action of ["create", "save", "submit", "clear", "remove"])
    await t.test(action, async (t) => {
      const f = await fixture(t, { channelType: "creator" });
      f.media();
      let item = action === "create" ? null : await f.save(await f.create());
      const review = ["clear", "remove"].includes(action);
      if (review) item = (await f.patch(item, "submit")).data.item;
      const before = submissionRows(f.raw);
      f.beforeBatch(() =>
        review
          ? f.raw.exec(
              "UPDATE organization_memberships SET status='revoked' WHERE id='fixture_owner'",
            )
          : f.raw.exec(
              "UPDATE channel_memberships SET status='revoked',revoked_by='owner@fixture.test',revoked_at='2026-10-07T00:00:00Z',revocation_reason='Access ended',version=version+1 WHERE id='member_brand_editor'",
            ),
      );
      const result =
        action === "create"
          ? await f.send("POST", { mediaId: "film" })
          : await f.patch(
              item,
              action,
              action === "save"
                ? { title: "Forbidden saved revision" }
                : review
                  ? { reviewNote: "Review should not persist." }
                  : {},
              { role: review ? "owner" : "brand_editor" },
            );
      assert.equal(
        result.response.status,
        action === "create" ? 403 : 409,
        JSON.stringify(result.data),
      );
      assert.equal(result.data.item, undefined, "access conflict must not return private history");
      assert.deepEqual(
        submissionRows(f.raw),
        before,
        "revocation must not write a submission, new revision or successful audit",
      );
    });
});

test("actual creator account rebinding cannot reuse the original editor session", async (t) => {
  const f = await fixture(t, { channelType: "creator" });
  f.media();
  const item = await f.save(await f.create());
  const before = submissionRows(f.raw);
  f.beforeBatch(() =>
    f.raw.exec(
      "UPDATE channel_memberships SET account_user_id='replacement_account',version=version+1 WHERE id='member_brand_editor'",
    ),
  );
  const result = await f.patch(item, "submit");
  assert.equal(result.response.status, 409);
  assert.deepEqual(submissionRows(f.raw), before);
});

test("malformed action values cannot coerce into an authorized review or create audit records", async (t) => {
  const f = await fixture(t);
  f.media();
  const item = await f.save(await f.create());
  const before = submissionRows(f.raw);
  for (const action of [
    ["save"],
    ["submit"],
    ["clear"],
    ["remove"],
    { value: "clear" },
    { toString: "clear" },
    null,
    1,
    true,
  ]) {
    const result = await f.patch(item, action);
    assert.equal(result.response.status, 400, JSON.stringify(action));
    assert.equal(result.data.error, "SUBMISSION_ACTION_INVALID");
    assert.equal(result.data.item, undefined);
    assert.deepEqual(
      submissionRows(f.raw),
      before,
      "malformed action cannot create revisions, state transitions or audit success",
    );
  }
  assert.deepEqual((await f.send("GET")).data.items[0].history, item.history);
});

test("history is scoped to each authorized package and list query count does not grow per package", async (t) => {
  const f = await fixture(t);
  f.media();
  const first = await f.save(await f.create(), { revisionNotes: "First package revision" });
  let start = f.queryCount();
  const firstList = await f.send("GET");
  const oneCount = f.queryCount() - start;
  assert.deepEqual(firstList.data.items[0].history, first.history);
  f.media("second");
  let second = await f.create("second");
  second = await f.save(second, { revisionNotes: "Second package revision" });
  f.media("other", f.other);
  const other = await f.send("POST", { mediaId: "other" }, { slug: f.other.slug, role: "owner" });
  assert.equal(other.response.status, 201);
  start = f.queryCount();
  const list = await f.send("GET");
  assert.equal(
    f.queryCount() - start,
    oneCount,
    "history must use a set query, not one extra query per package",
  );
  assert.equal(list.data.items.length, 2);
  assert.deepEqual(list.data.items.find((item) => item.id === first.id).history, first.history);
  assert.deepEqual(list.data.items.find((item) => item.id === second.id).history, second.history);
  assert.ok(
    !JSON.stringify(list.data).includes(other.data.item.id),
    "other channel history cannot appear in authorized list",
  );
  const denied = await f.send("GET", {}, { slug: f.other.slug });
  assert.equal(denied.response.status, 403);
  assert.equal(denied.data.items, undefined);
});

test("long histories return the most recent 100 actual entries in chronological order with an explicit truncation flag", async (t) => {
  const f = await fixture(t);
  f.media();
  let item = await f.create();
  for (let revision = 2; revision <= 103; revision++)
    item = await f.save(item, { revisionNotes: `Revision ${revision}` });
  assert.equal(item.history.length, 100);
  assert.equal(item.historyTruncated, true);
  assert.equal(item.history[0].revision, 4);
  assert.equal(item.history.at(-1).revision, 103);
  assert.deepEqual(
    item.history.map((event) => event.revision),
    Array.from({ length: 100 }, (_, index) => index + 4),
  );
  assert.ok(
    item.history.every(
      (event) => event.action === "saved" && event.note === `Revision ${event.revision}`,
    ),
  );
  assert.equal(new Set(item.history.map((event) => event.id)).size, 100);
  const list = await f.send("GET");
  assert.deepEqual(list.data.items[0].history, item.history);
  assert.equal(list.data.items[0].historyTruncated, true);
});

test("history breaks equal timestamp ties by revision and workflow stage deterministically", async (t) => {
  const f = await fixture(t);
  f.media();
  const RealDate = Date;
  const fixed = "2026-10-07T00:00:00.000Z";
  let item;
  try {
    globalThis.Date = class extends RealDate {
      constructor(value = fixed) {
        super(value);
      }
    };
    item = await f.create();
    item = await f.save(item, { revisionNotes: "Initial cut" });
    item = (await f.patch(item, "submit")).data.item;
    item = (await f.patch(item, "remove", { reviewNote: "Revise opening" }, { role: "owner" })).data
      .item;
    item = await f.save(item, { revisionNotes: "Revised opening" });
    item = (await f.patch(item, "submit")).data.item;
    item = (await f.patch(item, "clear", { reviewNote: "Reviewed" }, { role: "owner" })).data.item;
  } finally {
    globalThis.Date = RealDate;
  }
  assert.ok(item.history.every((event) => event.occurredAt === fixed));
  assert.deepEqual(
    item.history.map((event) => [event.action, event.revision]),
    [
      ["created", 1],
      ["saved", 2],
      ["submitted", 2],
      ["changes_requested", 2],
      ["saved", 3],
      ["submitted", 3],
      ["approved", 3],
    ],
  );
  assert.deepEqual((await f.send("GET")).data.items[0].history, item.history);
});
