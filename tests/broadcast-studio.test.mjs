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
const muxApi = await loadTs("lib/server/mux-api.ts", (source) =>
  source.replace(
    'import { env } from "cloudflare:workers";',
    'const env = { MUX_TOKEN_ID: "token-id", MUX_TOKEN_SECRET: "token-secret" };',
  ),
);
globalThis.__tngoMuxApi = muxApi;
const server = await loadTs("lib/server/broadcast-control.ts", (source) =>
  source.replace(
    /import \{[\s\S]*?\} from "\.\/mux-api";/,
    `const { createMuxApi, muxCredentials, MUX_ID, MUX_MAX_SIMULCAST_TARGETS, MUX_RTMPS_INGEST_URL } = globalThis.__tngoMuxApi;`,
  ),
);

const STREAM = "s".repeat(40);

/** An in-memory Mux live stream: the status follows enable/disable, targets attach by id. */
function provider(fail = "") {
  const calls = [];
  const state = { status: "idle", targets: [] };
  return {
    calls,
    state,
    createInput: async (operationKey) => {
      calls.push(["create", operationKey]);
      return { id: STREAM, status: "idle", streamKey: "ingest-secret" };
    },
    getInput: async (id) => ({ id, status: state.status, targets: [...state.targets] }),
    setInputEnabled: async (_id, enabled) => {
      calls.push(["input", enabled]);
      if (fail === `input:${enabled}`) throw new Error("input failure");
      state.status = enabled ? "idle" : "disabled";
    },
    addTarget: async (_id, _url, key) => {
      calls.push(["target", key]);
      if (fail === `target:${key}`) throw new Error("lost response");
      const id = `target${key.replace(/[^A-Za-z0-9]/g, "")}`;
      state.targets.push(id);
      return id;
    },
    removeTarget: async (_id, target) => {
      calls.push(["remove", target]);
      if (fail === `remove:${target}`) throw new Error("remove failure");
      state.targets = state.targets.filter((value) => value !== target);
    },
    findInputs: async () => [STREAM],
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
  // A show that only TNGO carries has no outside destination and no destination policy to accept.
  const arm = (destinationCount, policyAcknowledged) =>
    domain.nextBroadcastStatus({
      status: "prepared",
      action: "arm",
      sourceType: "live_encoder",
      playoutReady: false,
      destinationCount,
      policyAcknowledged,
    });
  assert.equal(arm(0, false), "armed");
  assert.throws(() => arm(1, false), /DESTINATION_POLICY_REQUIRED/);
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

test("simulcast accepts the RTMPS endpoints Facebook, Instagram and X issue", () => {
  const accepted = [
    [
      "facebook",
      "rtmps://live-api-s.facebook.com:443/rtmp/",
      "rtmps://live-api-s.facebook.com:443/rtmp/",
    ],
    [
      "facebook",
      "rtmps://live-api-s.facebook.com/rtmp/",
      "rtmps://live-api-s.facebook.com:443/rtmp/",
    ],
    [
      "instagram",
      "rtmps://edgetee-upload-ams4-1.xx.fbcdn.net:443/rtmp/",
      "rtmps://edgetee-upload-ams4-1.xx.fbcdn.net:443/rtmp/",
    ],
    ["x", " rtmps://va.pscp.tv:443/x ", "rtmps://va.pscp.tv:443/x"],
    [
      "youtube",
      "rtmps://b.rtmps.youtube.com:443/live2?backup=1",
      "rtmps://b.rtmps.youtube.com:443/live2?backup=1",
    ],
  ];
  for (const [provider, value, expected] of accepted)
    assert.equal(domain.validateBroadcastDestination(provider, value), expected);
  for (const [provider, value] of [
    ["facebook", "rtmp://live-api-s.facebook.com:80/rtmp/"],
    ["facebook", "rtmps://live-api-s.facebook.com:443/rtmp/FB-123?s_bl=1"],
    ["instagram", "rtmps://edgetee-upload.evil.example:443/rtmp/"],
    ["instagram", "rtmps://live-api-s.facebook.com:443/rtmp/"],
    ["x", "rtmps://va.pscp.tv.evil.example:443/x"],
    ["x", "rtmps://va.pscp.tv:443/x/streamkey"],
    ["twitch", "rtmps://live.twitch.tv:443/app"],
  ])
    assert.throws(() => domain.validateBroadcastDestination(provider, value), /URL_INVALID/);
  assert.deepEqual(domain.BROADCAST_PROVIDERS, ["youtube", "facebook", "instagram", "x"]);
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

const destinations = [
  { id: "one", url: "rtmps://a.rtmps.youtube.com:443/live2", streamKey: "first-secret" },
  { id: "two", url: "rtmps://a.rtmps.youtube.com:443/live2", streamKey: "second-secret" },
];

test("provisioning stores each Mux id first, keeps the stream disabled and rolls back loudly", async () => {
  const done = provider();
  const ingest = [];
  const result = await server.provisionBroadcast(
    "stable-operation-key",
    destinations,
    {
      inputCreated: async (id, value) => ingest.push([id, value]),
      outputCreated: async () => {},
    },
    done,
  );
  assert.deepEqual(ingest, [
    [STREAM, { url: "rtmps://global-live.mux.com:443/app", streamKey: "ingest-secret" }],
  ]);
  assert.equal(done.state.status, "disabled");
  assert.deepEqual(
    result.outputs.map((output) => output.uid),
    ["targetfirstsecret", "targetsecondsecret"],
  );
  assert.ok(
    done.calls.findIndex((call) => call[0] === "input") <
      done.calls.findIndex((call) => call[0] === "target"),
    "the stream is disabled before any simulcast target is attached",
  );

  const persisted = [];
  const mock = provider("target:second-secret");
  await assert.rejects(
    server.provisionBroadcast(
      "stable-operation-key",
      destinations,
      {
        inputCreated: async (id) => persisted.push(["input", id]),
        outputCreated: async (id, uid) => persisted.push([id, uid]),
      },
      mock,
    ),
    /lost response/,
  );
  assert.deepEqual(
    persisted.map((entry) => entry[0]),
    ["input", "one"],
  );
  assert.deepEqual(mock.state.targets, []);
  assert.equal(mock.state.status, "disabled");

  const rollbackFailure = provider("remove:targetfirstsecret");
  rollbackFailure.addTarget = (
    (add) =>
    async (...args) => {
      if (args[2] === "second-secret") throw new Error("failed");
      return add(...args);
    }
  )(rollbackFailure.addTarget);
  await assert.rejects(
    server.provisionBroadcast("stable-operation-key", destinations, hooks(), rollbackFailure),
    /ROLLBACK_INCOMPLETE/,
  );
  await assert.rejects(
    server.provisionBroadcast(
      "stable-operation-key",
      Array.from({ length: 7 }, (_, index) => ({ ...destinations[0], id: `d${index}` })),
      hooks(),
      provider(),
    ),
    /TOO_MANY_TARGETS/,
  );
});

test("start requires every target and a disabled stream; stop verifies Mux reports disabled", async () => {
  const ready = provider();
  ready.state.status = "disabled";
  ready.state.targets = ["targetone", "targettwo"];
  await assert.rejects(
    server.startBroadcast(STREAM, ["targetone", "targetmissing"], ready),
    /NOT_PREPARED/,
  );
  assert.equal(ready.calls.length, 0);
  await server.startBroadcast(STREAM, ["targetone", "targettwo"], ready);
  assert.equal(ready.state.status, "idle");

  const failing = provider("input:true");
  failing.state.status = "disabled";
  await assert.rejects(server.startBroadcast(STREAM, [], failing), /input failure/);
  assert.deepEqual(failing.calls.at(-1), ["input", false]);

  const stopped = provider();
  stopped.state.status = "active";
  await server.stopAndVerifyBroadcast(STREAM, stopped);
  assert.equal(stopped.state.status, "disabled");
  const unverified = provider();
  unverified.setInputEnabled = async () => {};
  unverified.state.status = "active";
  await assert.rejects(server.stopAndVerifyBroadcast(STREAM, unverified), /STOP_NOT_VERIFIED/);
  await assert.rejects(
    server.stopAndVerifyBroadcast(STREAM, provider("input:false")),
    /STOP_INCOMPLETE/,
  );
});

test("a simulcast target is never removed from a live stream, and recovery needs one exact match", async () => {
  const live = provider();
  live.state.status = "active";
  live.state.targets = ["targetone"];
  await assert.rejects(server.removeBroadcastTarget(STREAM, "targetone", live), /TARGET_LIVE/);
  live.state.status = "disabled";
  await server.removeBroadcastTarget(STREAM, "targetone", live);
  assert.deepEqual(live.state.targets, []);
  await server.removeBroadcastTarget(STREAM, "targetone", live);

  assert.equal(await server.recoverBroadcastInput("op", provider()), STREAM);
  const none = provider();
  none.findInputs = async () => [];
  await assert.rejects(server.recoverBroadcastInput("op", none), /ID_UNCERTAIN/);
  const two = provider();
  two.findInputs = async () => [STREAM, "t".repeat(40)];
  await assert.rejects(server.recoverBroadcastInput("op", two), /ID_UNCERTAIN/);
});

test("Mux live API sends signed, recorded, reconnect-safe streams and pages through the list", async () => {
  const requests = [];
  const fetcher = async (input, init) => {
    const url = new URL(String(input));
    requests.push({ method: init.method, path: url.pathname + url.search, body: init.body });
    assert.equal(init.headers.authorization, `Basic ${btoa("token-id:token-secret")}`);
    if (init.method === "POST" && url.pathname.endsWith("/live-streams"))
      return Response.json({
        data: { id: STREAM, status: "idle", stream_key: "key", passthrough: "p" },
      });
    if (url.pathname.endsWith("/live-streams")) {
      const page = Number(url.searchParams.get("page"));
      const count = page === 1 ? 100 : 3;
      return Response.json({
        data: Array.from({ length: count }, (_, index) => ({
          id: `stream${page}x${String(index).padStart(8, "0")}`,
          status: "disabled",
          passthrough: page === 2 && index === 1 ? "tngo-broadcast:op" : "other",
        })),
      });
    }
    if (init.method === "PUT") return Response.json({ data: {} });
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json({ data: { id: "target12345", status: "idle" } });
  };
  const api = muxApi.createMuxApi({ tokenId: "token-id", tokenSecret: "token-secret" }, fetcher);
  const stream = await api.createLiveStream("tngo-broadcast:op");
  assert.equal(stream.id, STREAM);
  assert.deepEqual(JSON.parse(requests[0].body), {
    playback_policies: ["signed"],
    new_asset_settings: { playback_policies: ["signed"] },
    latency_mode: "standard",
    reconnect_window: 60,
    use_slate_for_standard_latency: true,
    passthrough: "tngo-broadcast:op",
  });
  const provider = server.muxBroadcastProvider(api);
  assert.deepEqual(await provider.findInputs("op"), [`stream2x${"1".padStart(8, "0")}`]);
  assert.deepEqual(
    requests.filter((r) => r.method === "GET").map((r) => r.path),
    ["/video/v1/live-streams?limit=100&page=1", "/video/v1/live-streams?limit=100&page=2"],
  );
  await provider.setInputEnabled(STREAM, false);
  assert.equal(requests.at(-1).path, `/video/v1/live-streams/${STREAM}/disable`);
  await provider.removeTarget(STREAM, "target12345");
  assert.equal(requests.at(-1).method, "DELETE");
  await assert.rejects(api.getLiveStream("../other"), /MUX_LIVE_INVALID/);
  await assert.rejects(
    api.addSimulcastTarget(STREAM, "https://example.com", "key", "p"),
    /MUX_TARGET_INVALID/,
  );
  const unconfigured = muxApi.createMuxApi({}, fetcher);
  await assert.rejects(unconfigured.getLiveStream(STREAM), /MUX_NOT_CONFIGURED/);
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
    "INSERT OR IGNORE INTO organization_memberships (id,organization_id,user_email,role,status,created_at,account_user_id) VALUES ('membership_broadcast_owner','org_tngo','broadcast-owner@tngo.tv','platform_owner','active','now','clerk:broadcast-owner')",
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
    "INSERT INTO channel_social_links (id,organization_id,channel_id,provider,label,handle,profile_url,visibility,sort_order,version,created_by,updated_by,created_at,updated_at,actor_account_user_id) VALUES ('social_tngo_youtube','org_tngo','channel_tngo_originals','youtube','YouTube','@TNGOTV','https://www.youtube.com/@TNGOTV','public',0,1,?,?, 'now','now','clerk:broadcast-owner')",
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
  const [collection, action, reveal, revoke, page, publicProfiles, mux] = await Promise.all([
    read("app/api/studio/broadcasts/route.ts"),
    read("app/api/studio/broadcasts/[eventId]/route.ts"),
    read("app/api/studio/broadcasts/[eventId]/ingest/route.ts"),
    read("app/api/studio/broadcasts/destinations/[destinationId]/route.ts"),
    read("app/studio/broadcasts/page.tsx"),
    read("app/api/v1/tngo-socials/route.ts"),
    read("lib/server/mux-api.ts"),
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
  assert.match(mux, /playback_policies: \["signed"\]/);
  assert.doesNotMatch(mux, /public/);
});

test("owner broadcast playback uses the active stream and switches to its signed recording after stop", async () => {
  let owner = false;
  const event = { inputId: STREAM, status: "forwarding" };
  const stream = {
    status: "active",
    playback_ids: [
      { id: "public", policy: "public" },
      { id: "live", policy: "signed" },
    ],
    recent_asset_ids: ["previousSession", "recorded"],
  };
  const asset = { status: "ready", playback_ids: [{ id: "recording", policy: "signed" }] };
  const signed = [];
  const request = new Request("https://tngo.tv/api/studio/broadcasts/event/playback", {
    method: "POST",
  });
  globalThis.__tngoBroadcastPlayback = {
    requireStudioOwner: async (incoming, options) => {
      assert.equal(incoming, request);
      assert.equal(options.sameOrigin, true);
      return owner ? {} : { response: new Response(null, { status: 403 }) };
    },
    getD1: () => ({
      prepare(sql) {
        assert.match(sql, /organization_id = 'org_tngo'/);
        assert.match(sql, /channel_id = 'channel_tngo_originals'/);
        return { bind: (id) => ({ first: () => (id === "event" ? event : null) }) };
      },
    }),
    muxCredentials: () => ({}),
    createMuxApi: () => ({
      getLiveStream: async (id) => {
        assert.equal(id, STREAM);
        return stream;
      },
      getAsset: async (id) => {
        assert.equal(id, "recorded");
        return asset;
      },
    }),
    muxSigningKey: () => ({}),
    signMuxPlaybackToken: async (id) => {
      signed.push(id);
      return "fixture";
    },
    muxSignedHlsUrl: (id) => `https://stream.mux.com/${id}.m3u8`,
    apiError: (_code, _message, status) => new Response(null, { status }),
  };
  try {
    const route = await loadTs("app/api/studio/broadcasts/[eventId]/playback/route.ts", (source) =>
      source
        .replace(/^import \{ logError \}[^;]+;$/m, "")
        .replace(
          /import \{([^}]+)\} from "[^"]+";/gs,
          "const {$1} = globalThis.__tngoBroadcastPlayback;",
        ),
    );
    const post = (eventId = "event") =>
      route.POST(request, { params: Promise.resolve({ eventId }) });
    assert.equal((await post()).status, 403);
    owner = true;
    assert.equal((await post("unknown")).status, 409);
    stream.status = "idle";
    assert.equal((await post()).status, 409);
    stream.status = "active";
    const live = await post();
    assert.equal(live.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await live.json(), { manifestUrl: "https://stream.mux.com/live.m3u8" });
    event.status = "stopped";
    asset.status = "preparing";
    assert.equal((await post()).status, 409);
    asset.status = "ready";
    const recording = await post();
    assert.deepEqual(await recording.json(), {
      manifestUrl: "https://stream.mux.com/recording.m3u8",
    });
    assert.deepEqual(signed, ["live", "recording"]);
  } finally {
    delete globalThis.__tngoBroadcastPlayback;
  }
});
