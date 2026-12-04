import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const read = (name) => readFile(new URL(name, root), "utf8");
async function loadTs(name, transform = (source) => source) {
  const code = transpileFixture(transform(await read(name)), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}
const domain = await loadTs("lib/domain/broadcast-control.ts");
const server = await loadTs("lib/server/broadcast-control.ts", (source) =>
  source.replace(
    /import \{[\s\S]*?\} from "\.\/cloudflare-stream";/,
    "const createDisabledStreamLiveInput=undefined,createDisabledStreamLiveOutput=undefined,deleteStreamLiveOutput=undefined,getStreamLiveInput=undefined,getStreamLiveInputLifecycle=undefined,listStreamLiveOutputs=undefined,setStreamLiveInputEnabled=undefined,setStreamLiveOutputEnabled=undefined;",
  ),
);

function provider(fail = "") {
  const calls = [];
  const outputs = new Map();
  return {
    calls,
    createInput: async (_title, operationKey) => ({
      uid: "a".repeat(32),
      enabled: false,
      meta: { operationKey },
      rtmps: { url: "rtmps://live.cloudflare.com/live", streamKey: "ingest-secret" },
    }),
    createOutput: async (_id, _url, key) => {
      calls.push(["create", key]);
      if (fail === `create:${key}`) throw new Error("lost response");
      const value = { uid: `output_${key}`, enabled: false };
      outputs.set(value.uid, value);
      return value;
    },
    setInput: async (_id, enabled) => {
      calls.push(["input", enabled]);
      if (fail === `input:${enabled}`) throw new Error("input failure");
    },
    setOutput: async (_id, uid, enabled) => {
      calls.push(["output", uid, enabled]);
      if (fail === `${uid}:${enabled}`) throw new Error("output failure");
      const value = outputs.get(uid) ?? { uid };
      outputs.set(uid, { ...value, enabled });
    },
    deleteOutput: async (_id, uid) => {
      calls.push(["delete", uid]);
      outputs.delete(uid);
    },
    getInput: async () => ({ uid: "a".repeat(32), enabled: false, status: "client_disconnect" }),
    getLifecycle: async () => ({ live: false }),
    listOutputs: async () => [...outputs.values()],
  };
}

const hooks = () => ({ inputCreated: async () => {}, outputCreated: async () => {} });

test("state, policy, URL, and prerecorded executor gates fail closed", () => {
  assert.equal(
    domain.nextBroadcastStatus({
      status: "draft",
      action: "prepare",
      sourceType: "live_encoder",
      playoutReady: false,
      destinationCount: 1,
      policyAcknowledged: true,
    }),
    "prepared",
  );
  assert.throws(
    () =>
      domain.nextBroadcastStatus({
        status: "prepared",
        action: "start",
        sourceType: "live_encoder",
        playoutReady: false,
        destinationCount: 1,
        policyAcknowledged: true,
      }),
    /TRANSITION_INVALID/,
  );
  assert.throws(
    () =>
      domain.nextBroadcastStatus({
        status: "prepared",
        action: "arm",
        sourceType: "prerecorded_programme",
        playoutReady: false,
        destinationCount: 1,
        policyAcknowledged: true,
      }),
    /PLAYOUT_EXECUTOR_REQUIRED/,
  );
  assert.throws(
    () => domain.assertDestinationPolicy("youtube", "firearm_handling", true),
    /YOUTUBE_FIREARM_LIVE_BLOCKED/,
  );
  assert.equal(
    domain.validateBroadcastDestination("youtube", "rtmps://a.rtmps.youtube.com:443/live2"),
    "rtmps://a.rtmps.youtube.com:443/live2",
  );
  for (const value of [
    "rtmp://a.rtmps.youtube.com:443/live2",
    "rtmps://user:key@a.rtmps.youtube.com:443/live2",
    "rtmps://a.rtmp.youtube.com:443/live2",
    "rtmps://live-upload.instagram.com:443/live",
    "rtmps://evil.example:443/live?token=x",
  ])
    assert.throws(() => domain.validateBroadcastDestination("youtube", value), /URL_INVALID/);
});

test("social profile validation is exact and accepts the supplied Facebook profile", () => {
  assert.equal(
    domain.validateOfficialSocialProfile("youtube", "https://www.youtube.com/@TNGOTV"),
    "https://www.youtube.com/@TNGOTV",
  );
  assert.equal(
    domain.validateOfficialSocialProfile("instagram", "https://www.instagram.com/tngo.tv"),
    "https://www.instagram.com/tngo.tv",
  );
  assert.equal(
    domain.validateOfficialSocialProfile("x", "https://x.com/officialtngo"),
    "https://x.com/officialtngo",
  );
  assert.equal(
    domain.validateOfficialSocialProfile("facebook", "https://www.facebook.com/tngotv"),
    "https://www.facebook.com/tngotv",
  );
  assert.match(domain.formatBroadcastSchedule("2026-09-05T12:30:00Z", "en-US"), /Sep 5, 2026/);
  assert.throws(
    () => domain.validateOfficialSocialProfile("x", "https://x.com/officialtngo?token=x"),
    /SOCIAL_URL_INVALID/,
  );
  assert.throws(
    () => domain.validateOfficialSocialProfile("facebook", "https://facebook.com/tngo"),
    /SOCIAL_URL_INVALID/,
  );
});

test("provisioning durably reports each provider id and rolls back without swallowing failures", async () => {
  const persisted = [];
  const mock = provider("create:second-secret");
  await assert.rejects(
    server.provisionBroadcast(
      "Test",
      "stable-operation-key",
      [
        { id: "one", url: "rtmps://a.rtmps.youtube.com:443/live2", streamKey: "first-secret" },
        { id: "two", url: "rtmps://a.rtmps.youtube.com:443/live2", streamKey: "second-secret" },
      ],
      {
        inputCreated: async (uid) => persisted.push(["input", uid]),
        outputCreated: async (id, uid) => persisted.push([id, uid]),
      },
      mock,
    ),
  );
  assert.deepEqual(
    persisted.map((entry) => entry[0]),
    ["input", "one"],
  );
  assert.ok(mock.calls.some((call) => call[0] === "delete"));
  const rollbackFailure = provider("output_first-secret:false");
  await assert.rejects(
    server.provisionBroadcast(
      "Test",
      "stable-operation-key",
      [
        { id: "one", url: "rtmps://a.rtmps.youtube.com:443/live2", streamKey: "first-secret" },
        { id: "two", url: "rtmps://a.rtmps.youtube.com:443/live2", streamKey: "second-secret" },
      ],
      hooks(),
      {
        ...rollbackFailure,
        createOutput: async (...args) => {
          if (args[2] === "second-secret") throw new Error("failed");
          return rollbackFailure.createOutput(...args);
        },
      },
    ),
    /ROLLBACK_INCOMPLETE/,
  );
});

test("start rollback includes the ambiguous failed target and stop verifies disabled state", async () => {
  const mock = provider("output_two:true");
  await assert.rejects(server.startBroadcast("a".repeat(32), ["output_one", "output_two"], mock));
  assert.ok(
    mock.calls.some(
      (call) => call[0] === "output" && call[1] === "output_two" && call[2] === false,
    ),
  );
  const stopped = provider();
  stopped.outputs = undefined;
  await server.stopAndVerifyBroadcast("a".repeat(32), [], stopped);
  const unverified = provider();
  unverified.getInput = async () => ({ uid: "a".repeat(32), enabled: true });
  await assert.rejects(
    server.stopAndVerifyBroadcast("a".repeat(32), [], unverified),
    /STOP_NOT_VERIFIED/,
  );
  const lifecycleUnknown = provider();
  lifecycleUnknown.getLifecycle = async () => ({});
  await assert.rejects(
    server.stopAndVerifyBroadcast("a".repeat(32), [], lifecycleUnknown),
    /STOP_NOT_VERIFIED/,
  );
});

test("Cloudflare live-input evidence uses the documented list envelope and input resource", async () => {
  const cloudflare = await loadTs("lib/server/cloudflare-stream.ts", (source) =>
    source.replace(
      'import { env } from "cloudflare:workers";',
      'const env = { CLOUDFLARE_ACCOUNT_ID: "account_12345678", CLOUDFLARE_STREAM_API_TOKEN: "test-token-abcdefghijklmnopqrstuvwxyz" };',
    ),
  );
  const originalFetch = globalThis.fetch;
  const paths = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    paths.push(url.pathname);
    const result = url.pathname.endsWith("/live_inputs")
      ? {
          liveInputs: [
            { uid: "a".repeat(32), enabled: false, meta: { operationKey: "prepare_00000001" } },
          ],
          range: 0,
          total: 1,
        }
      : { uid: "a".repeat(32), enabled: false, status: "client_disconnect" };
    return Response.json({ success: true, result });
  };
  try {
    const listed = await cloudflare.listStreamLiveInputs();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].meta.operationKey, "prepare_00000001");
    assert.deepEqual(await cloudflare.getStreamLiveInputLifecycle("a".repeat(32)), { live: false });
    assert.equal(
      paths.some((value) => value.endsWith("/lifecycle")),
      false,
    );
    assert.equal(
      paths.at(-1),
      `/client/v4/accounts/account_12345678/stream/live_inputs/${"a".repeat(32)}`,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

async function fullDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  const directory = new URL("../drizzle/", import.meta.url);
  const files = (await readdir(directory)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
  for (const name of files) {
    const sql = await readFile(path.join(directory.pathname, name), "utf8");
    for (const statement of sql
      .split("--> statement-breakpoint")
      .map((part) => part.trim())
      .filter(Boolean))
      db.exec(statement);
  }
  const latest = await read("drizzle/0025_tngo_originals_broadcast_audit.sql");
  for (const statement of latest
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean))
    db.exec(statement);
  return db;
}

function seedDestination(db) {
  db.prepare(
    "INSERT OR IGNORE INTO organizations (id,slug,name,kind,status,version,created_at,updated_at) VALUES ('org_tngo','tngo','TNGO','platform','active',1,'now','now')",
  ).run();
  db.prepare(
    "INSERT OR IGNORE INTO channels (id,organization_id,slug,name,description,channel_type,verification_status,publishing_status,version,created_at,updated_at) VALUES ('channel_tngo_originals','org_tngo','tngo-originals','TNGO Originals','','platform','verified','active',1,'now','now')",
  ).run();
  db.prepare(
    "INSERT OR IGNORE INTO organization_memberships (id,organization_id,user_email,role,status,created_at) VALUES ('membership_broadcast_owner','org_tngo','broadcast-owner@tngo.tv','platform_owner','active','now')",
  ).run();
  const owner = db
    .prepare(
      "SELECT user_email AS email FROM organization_memberships WHERE organization_id='org_tngo' AND status='active' AND role IN ('owner','platform_owner') LIMIT 1",
    )
    .get();
  assert.ok(owner);
  const id = "broadcast_destination_00000000-0000-0000-0000-000000000001";
  db.prepare(
    "INSERT INTO broadcast_secret_subjects (id,organization_id,channel_id,subject_type,purpose,created_by,created_at) VALUES (?,'org_tngo','channel_tngo_originals','distribution_destination','rtmp_stream_key',?,'now')",
  ).run(id, owner.email);
  db.prepare(
    "INSERT INTO channel_secret_versions (id,organization_id,channel_id,subject_type,subject_id,purpose,secret_version,algorithm,kdf,key_version,kdf_salt,iv,aad_sha256,ciphertext,created_by,created_at) VALUES ('secret_broadcast','org_tngo','channel_tngo_originals','distribution_destination',?,'rtmp_stream_key',1,'AES-256-GCM','HKDF-SHA-256',1,'salt','iv',?,'cipher',?,'now')",
  ).run(id, "a".repeat(64), owner.email);
  db.prepare(
    "INSERT INTO broadcast_destinations (id,organization_id,channel_id,provider,name,rtmps_url_redacted,secret_id,secret_version,status,policy_acknowledged,configuration_version,version,created_by,updated_by,created_at,updated_at) VALUES (?,'org_tngo','channel_tngo_originals','youtube','YouTube','rtmps://a.rtmps.youtube.com/…','secret_broadcast',1,'disabled',1,1,1,?,?, 'now','now')",
  ).run(id, owner.email, owner.email);
  return { id, owner: owner.email };
}

test("full migration chain enforces tenant, secret ownership, immutable snapshots, and CAS locks", async () => {
  const db = await fullDatabase();
  const { id, owner } = seedDestination(db);
  db.prepare(
    "INSERT INTO channel_social_links (id,organization_id,channel_id,provider,label,handle,profile_url,visibility,sort_order,version,created_by,updated_by,created_at,updated_at) VALUES ('social_tngo_youtube','org_tngo','channel_tngo_originals','youtube','YouTube','@TNGOTV','https://www.youtube.com/@TNGOTV','public',0,1,?,?, 'now','now')",
  ).run(owner, owner);
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM channel_social_links WHERE channel_id='channel_tngo_originals' AND visibility='public'",
      )
      .get().count,
    1,
  );
  db.prepare(
    "UPDATE channel_social_links SET visibility='hidden',version=2,updated_by=? WHERE id='social_tngo_youtube' AND version=1",
  ).run(owner);
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM channel_social_links WHERE channel_id='channel_tngo_originals' AND visibility='public'",
      )
      .get().count,
    0,
  );
  assert.throws(
    () =>
      db
        .prepare(
          "INSERT INTO channel_secret_versions (id,organization_id,channel_id,subject_type,subject_id,purpose,secret_version,algorithm,kdf,key_version,kdf_salt,iv,aad_sha256,ciphertext,created_by,created_at) VALUES ('secret_cross_subject','org_tngo','channel_tngo_originals','live_event',?,'live_ingest_key',1,'AES-256-GCM','HKDF-SHA-256',1,'salt','iv',?,'cipher',?,'now')",
        )
        .run(id, "c".repeat(64), owner),
    /tenant or subject/,
  );
  assert.throws(
    () =>
      db
        .prepare("UPDATE broadcast_destinations SET organization_id='wrong',version=2 WHERE id=?")
        .run(id),
    /immutable|ownership/,
  );
  assert.throws(
    () => db.prepare("UPDATE broadcast_destinations SET status='prepared' WHERE id=?").run(id),
    /stale/,
  );
  const eventId = "broadcast_event_00000000-0000-0000-0000-000000000001";
  db.prepare(
    "INSERT INTO broadcast_events (id,organization_id,channel_id,title,source_type,content_policy,status,playout_ready,destination_ids_json,create_idempotency_key,create_request_sha256,version,created_by,updated_by,created_at,updated_at) VALUES (?,'org_tngo','channel_tngo_originals','Test live','live_encoder','general','draft',0,?,'create-key-00000001',?,1,?,?,'now','now')",
  ).run(eventId, JSON.stringify([id]), "b".repeat(64), owner, owner);
  db.prepare(
    "INSERT INTO broadcast_event_destinations (event_id,destination_id,destination_version,secret_id,secret_version,status,version,updated_at) VALUES (?,?,1,'secret_broadcast',1,'disabled',1,'now')",
  ).run(eventId, id);
  assert.throws(
    () =>
      db
        .prepare(
          "INSERT INTO broadcast_event_destinations (event_id,destination_id,destination_version,secret_id,secret_version,status,version,updated_at) VALUES ('wrong',?,1,'secret_broadcast',1,'disabled',1,'now')",
        )
        .run(id),
    /foreign key|ownership/,
  );
  const first = db
    .prepare(
      "UPDATE broadcast_events SET status='provisioning',active_operation_key='op-one',active_operation_action='prepare',active_operation_from_version=1,version=2 WHERE id=? AND version=1 AND active_operation_key IS NULL",
    )
    .run(eventId);
  const second = db
    .prepare(
      "UPDATE broadcast_events SET status='provisioning',active_operation_key='op-two',active_operation_action='prepare',active_operation_from_version=1,version=2 WHERE id=? AND version=1 AND active_operation_key IS NULL",
    )
    .run(eventId);
  assert.equal(first.changes, 1);
  assert.equal(
    second.changes,
    0,
    "a distinct operation cannot call a provider after losing exact CAS ownership",
  );
  db.prepare(
    "UPDATE broadcast_destinations SET active_event_id=?,active_operation_key='op-one',version=version+1 WHERE id=? AND active_event_id IS NULL AND active_operation_key IS NULL",
  ).run(eventId, id);
  db.prepare(
    "UPDATE broadcast_destinations SET active_event_id=?,active_operation_key=NULL,version=version+1 WHERE id=? AND active_event_id=? AND active_operation_key='op-one'",
  ).run(eventId, id, eventId);
  const otherEvent = "broadcast_event_00000000-0000-0000-0000-000000000002";
  db.prepare(
    "INSERT INTO broadcast_events (id,organization_id,channel_id,title,source_type,content_policy,status,playout_ready,destination_ids_json,create_idempotency_key,create_request_sha256,version,created_by,updated_by,created_at,updated_at) VALUES (?,'org_tngo','channel_tngo_originals','Other live','live_encoder','general','draft',0,?,'create-key-00000002',?,1,?,?,'now','now')",
  ).run(otherEvent, JSON.stringify([id]), "d".repeat(64), owner, owner);
  const competing = db
    .prepare(
      "UPDATE broadcast_destinations SET active_event_id=?,active_operation_key='op-other',version=version+1 WHERE id=? AND active_operation_key IS NULL AND (active_event_id IS NULL OR active_event_id=?)",
    )
    .run(otherEvent, id, otherEvent);
  assert.equal(competing.changes, 0, "prepared destination reservation excludes a second event");
  db.close();
});

test("routes retain retry keys, hide secrets, serialize operations, and expose ingest only by confirmed owner POST", async () => {
  const [collection, action, reveal, revoke, page, publicProfiles, cloudflare] = await Promise.all([
    read("app/api/studio/broadcasts/route.ts"),
    read("app/api/studio/broadcasts/[eventId]/route.ts"),
    read("app/api/studio/broadcasts/[eventId]/ingest/route.ts"),
    read("app/api/studio/broadcasts/destinations/[destinationId]/route.ts"),
    read("app/studio/broadcasts/page.tsx"),
    read("app/api/v1/tngo-socials/route.ts"),
    read("lib/server/cloudflare-stream.ts"),
  ]);
  assert.doesNotMatch(
    collection.slice(
      collection.indexOf("export async function GET"),
      collection.indexOf("export async function POST"),
    ),
    /streamKey|ciphertext|ingest_secret/,
  );
  assert.match(collection, /create_request_sha256/);
  assert.ok(action.indexOf("await reserveOperation") < action.indexOf("await provisionBroadcast"));
  assert.match(action, /active_operation_key IS NULL/);
  assert.match(action, /readChannelSecret/);
  assert.match(revoke, /active_operation_key/);
  assert.match(reveal, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(reveal, /confirm !== true/);
  assert.match(reveal, /private, no-store/);
  assert.match(page, /eventCreateKey\.current/);
  assert.match(page, /operationKeys\.current/);
  assert.match(page, /Hide and clear/);
  assert.match(publicProfiles, /visibility='public'/);
  assert.doesNotMatch(publicProfiles, /secret|streamKey|ciphertext/);
  assert.match(cloudflare, /enabled: false/);
  assert.doesNotMatch(cloudflare, /deleteRecordingAfterDays/);
});
