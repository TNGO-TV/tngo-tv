import { asCustomer, getCustomerContext } from "../helpers/customer-context.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { insert, load } from "../helpers/studios-fixture.mjs";
import { payCreatorChannel } from "./creator-paid-subscription-fixture.mjs";
const sponsorReadsDomain = await load("lib/domain/sponsor-reads.ts");

const vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nPrivate fixture captions.";
async function fixture(t, { channelType = "manufacturer", paid = true } = {}) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../../drizzle/", import.meta.url)))
    .filter((name) => /^\d.*\.sql$/.test(name))
    .sort()) {
    raw.exec(await readFile(new URL(`../../drizzle/${file}`, import.meta.url), "utf8"));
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

export { fixture, vtt };
