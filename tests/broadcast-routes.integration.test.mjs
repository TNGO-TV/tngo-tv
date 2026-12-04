import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { timingSafeEqual } from "node:crypto";
import { load } from "./helpers/studios-fixture.mjs";
import { createBroadcastCaptureClient } from "../scripts/lib/broadcast-capture-client.mjs";
import { executeSupervisedBroadcastCapture } from "../scripts/lib/broadcast-capture-executor.mjs";
import ts from "typescript";

const OWNER = "broadcast-owner@tngo.tv";
const INPUT_UID = "a".repeat(32);

class D1Statement {
  constructor(database, sql, values = []) {
    this.database = database;
    this.sql = sql;
    this.values = values;
  }
  bind(...values) {
    return new D1Statement(this.database, this.sql, values);
  }
  first() {
    return this.database.raw.prepare(this.sql).get(...this.values) ?? null;
  }
  async all() {
    return { results: this.database.raw.prepare(this.sql).all(...this.values) };
  }
  async run() {
    const result = this.database.raw.prepare(this.sql).run(...this.values);
    return {
      meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) },
    };
  }
}

class D1Database {
  constructor(raw) {
    this.raw = raw;
  }
  prepare(sql) {
    return new D1Statement(this, sql);
  }
  async batch(statements) {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.raw.exec("COMMIT");
      return results;
    } catch (reason) {
      this.raw.exec("ROLLBACK");
      throw reason;
    }
  }
}

async function migratedDatabase({ through = Number.POSITIVE_INFINITY, reapplyLatest = true } = {}) {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  const directory = new URL("../drizzle/", import.meta.url);
  const files = (await readdir(directory))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name) && Number(name.slice(0, 4)) <= through)
    .sort();
  for (const name of files) {
    const sql = await readFile(path.join(directory.pathname, name), "utf8");
    for (const statement of sql
      .split("--> statement-breakpoint")
      .map((part) => part.trim())
      .filter(Boolean))
      raw.exec(statement);
  }
  if (reapplyLatest) {
    // Replay the original idempotent broadcast/recovery migration, not later ALTER TABLE migrations.
    const latest = await readFile(
      new URL(
        `../drizzle/${files.filter((name) => Number(name.slice(0, 4)) <= 26).at(-1)}`,
        import.meta.url,
      ),
      "utf8",
    );
    for (const statement of latest
      .split("--> statement-breakpoint")
      .map((part) => part.trim())
      .filter(Boolean))
      raw.exec(statement);
  }
  raw
    .prepare(
      "INSERT INTO organizations (id,slug,name,kind,status,version,created_at,updated_at) VALUES ('org_tngo','tngo','TNGO','platform','active',1,'now','now')",
    )
    .run();
  raw
    .prepare(
      "INSERT INTO channels (id,organization_id,slug,name,description,channel_type,verification_status,publishing_status,version,created_at,updated_at) VALUES ('channel_tngo_originals','org_tngo','tngo-originals','TNGO Originals','','platform','verified','active',1,'now','now')",
    )
    .run();
  raw
    .prepare(
      "INSERT INTO organization_memberships (id,organization_id,user_email,role,status,created_at) VALUES ('membership_broadcast_owner','org_tngo',?,'platform_owner','active','now')",
    )
    .run(OWNER);
  return new D1Database(raw);
}

async function loadRoute(name, dependencies) {
  let source = await readFile(new URL(`../${name}`, import.meta.url), "utf8");
  source = source.replace(/^import .*;\r?\n/gm, "");
  const key = `__tngoRouteDeps_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const injected = `const { env = {}, queueBroadcastCaptureStart, stopQueuedBroadcastCapture, getD1, validateBroadcastDestination, assertDestinationPolicy, validateOfficialSocialProfile, nextBroadcastStatus, channelAuditStatement, readBoundedJson, channelSecretInsertStatement, prepareChannelSecret, readChannelSecret, apiError, requireStudioOwner, sha256Hex, provisionBroadcast, startBroadcast, stopAndVerifyBroadcast, listStreamLiveInputs, listStreamLiveOutputs, deleteStreamLiveOutput, setStreamLiveOutputEnabled } = globalThis[${JSON.stringify(key)}];\n`;
  const code = transpileFixture(injected + source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(
    `data:text/javascript;base64,${Buffer.from(`${code}\n//# ${key}`).toString("base64")}`
  );
}

async function loadRealChannelAudit(database) {
  let source = await readFile(new URL("../lib/server/brand-studio.ts", import.meta.url), "utf8");
  source = source.replace(/^import .*;\r?\n/gm, "");
  const key = `__tngoAuditDeps_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = {
    getD1: () => database,
    sha256Hex: async (value) => createHash("sha256").update(value).digest("hex"),
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
    ownerIdentityAllowed: () => true,
    actorEmail: () => "",
    actorUserId: () => "",
    requireSameOrigin: () => null,
    requestId: (request) => request.headers.get("x-request-id") ?? "test-request-id",
  };
  const injected = `const { getD1, sha256Hex, apiError, actorEmail, actorUserId, requireSameOrigin, requestId, ownerIdentityAllowed } = globalThis[${JSON.stringify(key)}];\n`;
  const code = transpileFixture(injected + source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = await import(
    `data:text/javascript;base64,${Buffer.from(`${code}\n//# ${key}`).toString("base64")}`
  );
  return loaded.channelAuditStatement;
}

async function socialRouteDependencies(db) {
  const source = await readFile(
    new URL("../lib/domain/broadcast-control.ts", import.meta.url),
    "utf8",
  );
  const code = transpileFixture(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const domain = await import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
  return {
    getD1: () => db,
    validateOfficialSocialProfile: domain.validateOfficialSocialProfile,
    requireStudioOwner: async (request, options = {}) => {
      if (request.headers.get("x-test-owner") !== OWNER)
        return { response: Response.json({ message: "Owner required." }, { status: 401 }) };
      if (options.sameOrigin && request.headers.get("origin") !== new URL(request.url).origin)
        return { response: Response.json({ message: "Same origin required." }, { status: 403 }) };
      return { actor: OWNER };
    },
    readBoundedJson: async (request) => request.json(),
    apiError: (errorCode, message, status) =>
      Response.json(
        { code: errorCode, message },
        { status, headers: { "cache-control": "private, no-store" } },
      ),
    channelAuditStatement: await loadRealChannelAudit(db),
  };
}

function jsonRequest(pathname, body, options = {}) {
  return new Request(`https://tngo.tv${pathname}`, {
    method: options.method ?? "POST",
    headers: {
      origin: options.origin ?? "https://tngo.tv",
      "content-type": options.contentType ?? "application/json",
      "x-test-owner": options.owner === false ? "" : OWNER,
      ...(options.headers ?? {}),
    },
    body: JSON.stringify(body),
  });
}

async function body(response) {
  return response.json();
}

test("released initializer failure is reproduced through migration 0024 with the real audit statement", async () => {
  const db = await migratedDatabase({ through: 24, reapplyLatest: false });
  const collection = await loadRoute(
    "app/api/studio/broadcasts/route.ts",
    await socialRouteDependencies(db),
  );
  const response = await collection.POST(
    jsonRequest(
      "/api/studio/broadcasts",
      { action: "initialize_profiles" },
      { headers: { "x-request-id": "production-failure-reproduction" } },
    ),
  );
  assert.equal(response.status, 400);
  assert.equal((await body(response)).code, "channel audit event tenant or workspace mismatch");
  assert.equal(
    (await db.prepare("SELECT COUNT(*) AS count FROM channel_social_links").first()).count,
    0,
  );
  assert.equal(
    (await db.prepare("SELECT COUNT(*) AS count FROM channel_audit_events").first()).count,
    0,
  );
  db.raw.close();
});

test("canonical profile initializer writes audited profiles, preserves edits on retry, and projects publicly", async () => {
  const db = await migratedDatabase();
  const dependencies = await socialRouteDependencies(db);
  const collection = await loadRoute("app/api/studio/broadcasts/route.ts", dependencies);
  const publicProfiles = await loadRoute("app/api/v1/tngo-socials/route.ts", dependencies);

  assert.equal(
    (
      await collection.POST(
        jsonRequest("/api/studio/broadcasts", { action: "initialize_profiles" }, { owner: false }),
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await collection.POST(
        jsonRequest(
          "/api/studio/broadcasts",
          { action: "initialize_profiles" },
          { origin: "https://example.com" },
        ),
      )
    ).status,
    403,
  );

  assert.deepEqual(
    (await body(await publicProfiles.GET())).profiles.map((profile) => profile.provider),
    ["youtube", "instagram", "x", "facebook"],
    "owner-approved links appear before Studio initialization",
  );
  let response = await collection.POST(
    jsonRequest(
      "/api/studio/broadcasts",
      { action: "initialize_profiles" },
      { headers: { "x-request-id": "initialize-profiles-1" } },
    ),
  );
  assert.equal(response.status, 200);
  const profiles = (
    await db
      .prepare(
        "SELECT provider,label,handle,profile_url AS profileUrl,visibility,sort_order AS sortOrder,version,created_by AS createdBy FROM channel_social_links ORDER BY sort_order",
      )
      .all()
  ).results;
  assert.deepEqual(
    profiles.map((profile) => ({ ...profile })),
    [
      {
        provider: "youtube",
        label: "YouTube",
        handle: "@tngotv",
        profileUrl: "https://www.youtube.com/@tngotv",
        visibility: "public",
        sortOrder: 0,
        version: 1,
        createdBy: OWNER,
      },
      {
        provider: "instagram",
        label: "Instagram",
        handle: "@tngo.tv",
        profileUrl: "https://www.instagram.com/tngo.tv",
        visibility: "public",
        sortOrder: 1,
        version: 1,
        createdBy: OWNER,
      },
      {
        provider: "x",
        label: "X",
        handle: "@officialtngo",
        profileUrl: "https://x.com/officialtngo",
        visibility: "public",
        sortOrder: 2,
        version: 1,
        createdBy: OWNER,
      },
      {
        provider: "facebook",
        label: "Facebook",
        handle: "@tngotv",
        profileUrl: "https://www.facebook.com/tngotv",
        visibility: "public",
        sortOrder: 3,
        version: 1,
        createdBy: OWNER,
      },
    ],
  );
  const publicProjection = await body(await publicProfiles.GET());
  assert.deepEqual(
    publicProjection.profiles.map((profile) => profile.profileUrl),
    [
      "https://www.youtube.com/@tngotv",
      "https://www.instagram.com/tngo.tv",
      "https://x.com/officialtngo",
      "https://www.facebook.com/tngotv",
    ],
  );
  const firstAudit = await db
    .prepare(
      "SELECT actor_email AS actorEmail,actor_role AS actorRole,action,entity_type AS entityType,entity_id AS entityId,request_id AS requestId FROM channel_audit_events WHERE action='broadcast.profiles_initialized'",
    )
    .first();
  assert.deepEqual(
    { ...firstAudit },
    {
      actorEmail: OWNER,
      actorRole: "owner",
      action: "broadcast.profiles_initialized",
      entityType: "channel",
      entityId: "channel_tngo_originals",
      requestId: "initialize-profiles-1",
    },
  );

  response = await collection.POST(
    jsonRequest("/api/studio/broadcasts", {
      action: "update_profile",
      profileId: (
        await db.prepare("SELECT id FROM channel_social_links WHERE provider='youtube'").first()
      ).id,
      profileUrl: "https://www.youtube.com/@tngotv-edited",
      visibility: "hidden",
      version: 1,
    }),
  );
  assert.equal(response.status, 200);
  response = await collection.POST(
    jsonRequest(
      "/api/studio/broadcasts",
      { action: "initialize_profiles" },
      { headers: { "x-request-id": "initialize-profiles-2" } },
    ),
  );
  assert.equal(response.status, 200);
  const preserved = await db
    .prepare(
      "SELECT profile_url AS profileUrl,visibility,version FROM channel_social_links WHERE provider='youtube'",
    )
    .first();
  assert.deepEqual(
    { ...preserved },
    { profileUrl: "https://www.youtube.com/@tngotv-edited", visibility: "hidden", version: 2 },
  );
  assert.equal(
    (
      await db
        .prepare(
          "SELECT COUNT(*) AS count FROM channel_audit_events WHERE action='broadcast.profiles_initialized'",
        )
        .first()
    ).count,
    2,
  );
  assert.ok(
    !(await body(await publicProfiles.GET())).profiles.some(
      (profile) => profile.provider === "youtube",
    ),
    "hidden saved profile cannot reappear through defaults",
  );
  db.raw.exec("UPDATE channels SET publishing_status='draft' WHERE id='channel_tngo_originals'");
  assert.deepEqual(
    (await body(await publicProfiles.GET())).profiles,
    [],
    "inactive platform channel does not publish defaults",
  );
  db.raw.close();
});

test("canonical audit exception stays owner-only and initializer batches roll back when audit authorization fails", async () => {
  const db = await migratedDatabase();
  const dependencies = await socialRouteDependencies(db);
  const collection = await loadRoute("app/api/studio/broadcasts/route.ts", dependencies);
  db.raw.exec(
    "CREATE TRIGGER test_force_channel_audit_failure BEFORE INSERT ON channel_audit_events BEGIN SELECT RAISE(ABORT, 'forced channel audit failure'); END",
  );
  const response = await collection.POST(
    jsonRequest("/api/studio/broadcasts", { action: "initialize_profiles" }),
  );
  assert.equal(response.status, 400);
  assert.equal((await body(response)).code, "forced channel audit failure");
  assert.equal(
    (await db.prepare("SELECT COUNT(*) AS count FROM channel_social_links").first()).count,
    0,
  );
  assert.equal(
    (await db.prepare("SELECT COUNT(*) AS count FROM channel_audit_events").first()).count,
    0,
  );
  db.raw.exec("DROP TRIGGER test_force_channel_audit_failure");
  db.raw.prepare("DELETE FROM organization_memberships WHERE user_email=?").run(OWNER);
  assert.throws(
    () =>
      db.raw
        .prepare(
          "INSERT INTO channel_social_links (id,organization_id,channel_id,provider,label,handle,profile_url,visibility,sort_order,version,created_by,updated_by,created_at,updated_at) VALUES ('social_inactive_owner','org_tngo','channel_tngo_originals','youtube','YouTube','@tngotv','https://www.youtube.com/@tngotv','public',0,1,?,?, 'now','now')",
        )
        .run(OWNER, OWNER),
    /active owner/,
  );
  assert.throws(
    () =>
      db.raw
        .prepare(
          "INSERT INTO channel_audit_events (id,organization_id,channel_id,actor_email,actor_role,action,entity_type,entity_id,request_id,payload_json,payload_sha256,occurred_at,created_at) VALUES ('audit_cross_tenant','wrong_org','channel_tngo_originals',?,'owner','broadcast.profiles_initialized','channel','channel_tngo_originals','cross-tenant','{}',?,'now','now')",
        )
        .run(OWNER, "a".repeat(64)),
    /tenant or workspace mismatch/,
  );
  db.raw.close();
});

test("audit exception is limited to listed Broadcast actions and leaves generic workspace enforcement intact", async () => {
  const db = await migratedDatabase();
  const audit = await loadRealChannelAudit(db);
  const request = new Request("https://tngo.tv/api/studio/broadcasts", {
    headers: { "x-request-id": "audit-scope" },
  });
  await assert.rejects(
    (
      await audit(db, {
        actor: OWNER,
        actorRole: "owner",
        channelId: "channel_tngo_originals",
        action: "academy.course.published",
        entityType: "channel",
        entityId: "channel_tngo_originals",
        request,
      })
    ).run(),
    /tenant or workspace mismatch/,
  );

  db.raw
    .prepare(
      "INSERT INTO channels (id,organization_id,slug,name,description,channel_type,verification_status,publishing_status,version,created_at,updated_at) VALUES ('channel_workspace_test','org_tngo','workspace-test','Workspace Test','','manufacturer','verified','active',1,'now','now')",
    )
    .run();
  db.raw
    .prepare(
      "INSERT INTO channel_studio_workspaces (channel_id,organization_id,status,template_key,template_version,terms_version,created_by,updated_by,version,created_at,updated_at) VALUES ('channel_workspace_test','org_tngo','active','standard_channel_v1',1,'manufacturer_media_terms_v1',?,?,1,'now','now')",
    )
    .run(OWNER, OWNER);
  await (
    await audit(db, {
      actor: "brand-editor@example.com",
      actorRole: "brand_editor",
      channelId: "channel_workspace_test",
      action: "channel_social_link.submitted",
      entityType: "channel",
      entityId: "channel_workspace_test",
      request,
    })
  ).run();
  assert.equal(
    (
      await db
        .prepare(
          "SELECT COUNT(*) AS count FROM channel_audit_events WHERE channel_id='channel_workspace_test'",
        )
        .first()
    ).count,
    1,
  );
  db.raw.close();
});

for (const captureEnabled of [false, true])
  for (const destinationCount of [1, 2])
    test(`owner broadcast routes execute ${destinationCount}-destination lifecycle (capture=${captureEnabled}) against isolated SQLite with provider and secret fakes`, async (t) => {
      const db = await migratedDatabase();
      const audits = [];
      const secrets = new Map();
      const providerCalls = [];
      const providerInputs = new Map();
      const providerOutputs = new Map();
      let failProvisionAfterAllocation = false;
      let failStopVerification = false;
      let outputSequence = 0;

      const domain = await (async () => {
        const source = await readFile(
          new URL("../lib/domain/broadcast-control.ts", import.meta.url),
          "utf8",
        );
        const code = transpileFixture(source, {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText;
        return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
      })();

      const dependencies = {
        getD1: () => db,
        validateBroadcastDestination: domain.validateBroadcastDestination,
        assertDestinationPolicy: domain.assertDestinationPolicy,
        validateOfficialSocialProfile: domain.validateOfficialSocialProfile,
        nextBroadcastStatus: domain.nextBroadcastStatus,
        requireStudioOwner: async (request, options = {}) => {
          if (request.headers.get("x-test-owner") !== OWNER)
            return { response: Response.json({ message: "Owner required." }, { status: 401 }) };
          if (options.sameOrigin && request.headers.get("origin") !== new URL(request.url).origin)
            return {
              response: Response.json({ message: "Same origin required." }, { status: 403 }),
            };
          return { actor: OWNER };
        },
        readBoundedJson: async (request) => {
          if (request.headers.get("content-type") !== "application/json")
            throw new Error("REQUEST_CONTENT_TYPE_INVALID");
          const text = await request.text();
          if (new TextEncoder().encode(text).byteLength > 65_536)
            throw new Error("REQUEST_BODY_TOO_LARGE");
          const value = JSON.parse(text);
          if (!value || Array.isArray(value) || typeof value !== "object")
            throw new Error("REQUEST_BODY_INVALID");
          return value;
        },
        apiError: (code, message, status) =>
          Response.json(
            { code, message },
            { status, headers: { "cache-control": "private, no-store" } },
          ),
        sha256Hex: async (value) => createHash("sha256").update(value).digest("hex"),
        channelAuditStatement: async (database, entry) => {
          audits.push(entry);
          return database.prepare("SELECT 1");
        },
        prepareChannelSecret: async (input) => {
          const secret = {
            ...input,
            id: `secret_${crypto.randomUUID()}`,
            secretVersion: 1,
            algorithm: "AES-256-GCM",
            kdf: "HKDF-SHA-256",
            keyVersion: 1,
            kdfSalt: "test-salt",
            iv: "test-iv",
            aadSha256: "e".repeat(64),
            ciphertext: "test-ciphertext",
          };
          secrets.set(secret.id, input.value);
          return secret;
        },
        channelSecretInsertStatement: (database, secret) =>
          database
            .prepare(
              "INSERT INTO channel_secret_versions (id,organization_id,channel_id,subject_type,subject_id,purpose,secret_version,algorithm,kdf,key_version,kdf_salt,iv,aad_sha256,ciphertext,created_by,created_at) VALUES (?,'org_tngo',?,?,?,?,?,?,?,?,?,?,?,?,?,'now')",
            )
            .bind(
              secret.id,
              secret.channelId,
              secret.subjectType,
              secret.subjectId,
              secret.purpose,
              secret.secretVersion,
              secret.algorithm,
              secret.kdf,
              secret.keyVersion,
              secret.kdfSalt,
              secret.iv,
              secret.aadSha256,
              secret.ciphertext,
              secret.actor,
            ),
        readChannelSecret: async (input) => {
          const row = await db
            .prepare(
              "SELECT subject_type AS subjectType,subject_id AS subjectId,purpose,destroyed_at AS destroyedAt FROM channel_secret_versions WHERE id=? AND organization_id='org_tngo' AND channel_id=?",
            )
            .bind(input.secretId, input.channelId)
            .first();
          if (
            !row ||
            row.destroyedAt ||
            row.subjectType !== input.expectedSubjectType ||
            row.subjectId !== input.expectedSubjectId ||
            row.purpose !== input.expectedPurpose ||
            !secrets.has(input.secretId)
          )
            throw new Error("CHANNEL_SECRET_UNAVAILABLE");
          return secrets.get(input.secretId);
        },
        provisionBroadcast: async (title, operationKey, destinations, hooks) => {
          providerCalls.push(["prepare", title, operationKey]);
          providerInputs.set(INPUT_UID, { uid: INPUT_UID, enabled: false, meta: { operationKey } });
          if (failProvisionAfterAllocation) throw new Error("STREAM_LIVE_REQUEST_FAILED");
          await hooks.inputCreated(INPUT_UID, {
            url: "rtmps://live.cloudflare.com/live",
            streamKey: "private-ingest",
          });
          for (const destination of destinations) {
            const uid = `output_${String(++outputSequence).padStart(8, "0")}`;
            providerOutputs.set(uid, { uid, enabled: false, destinationId: destination.id });
            await hooks.outputCreated(destination.id, uid);
          }
        },
        startBroadcast: async (uid, outputs) => {
          providerCalls.push(["start", uid, ...outputs]);
          for (const output of outputs)
            providerOutputs.set(output, {
              ...providerOutputs.get(output),
              uid: output,
              enabled: true,
            });
          providerInputs.set(uid, { ...providerInputs.get(uid), uid, enabled: true });
        },
        stopAndVerifyBroadcast: async (uid, outputs) => {
          providerCalls.push(["stop", uid, ...outputs]);
          if (failStopVerification) throw new Error("BROADCAST_STOP_NOT_VERIFIED");
          for (const output of outputs)
            providerOutputs.set(output, {
              ...providerOutputs.get(output),
              uid: output,
              enabled: false,
            });
          providerInputs.set(uid, { ...providerInputs.get(uid), uid, enabled: false });
        },
        listStreamLiveInputs: async () => [...providerInputs.values()],
        listStreamLiveOutputs: async () => [...providerOutputs.values()],
        setStreamLiveOutputEnabled: async (_inputUid, outputUid, enabled) => {
          providerCalls.push(["output", outputUid, enabled]);
          providerOutputs.set(outputUid, {
            ...providerOutputs.get(outputUid),
            uid: outputUid,
            enabled,
          });
        },
        deleteStreamLiveOutput: async (_inputUid, outputUid) => {
          providerCalls.push(["delete", outputUid]);
          providerOutputs.delete(outputUid);
        },
      };

      let captureRoute, control, spoolRoot;
      if (captureEnabled) {
        const objects = new Map();
        const bucket = {
          put: async (key, bytes) => {
            if (!objects.has(key)) objects.set(key, Buffer.from(bytes));
            return { key };
          },
          get: async (key) => {
            const bytes = objects.get(key);
            return bytes
              ? { size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer }
              : null;
          },
        };
        dependencies.env = {
          BUCKET: bucket,
          TNGO_BROADCAST_CAPTURE_ENABLED: "true",
          TNGO_BROADCAST_CAPTURE_TOKEN: "a".repeat(64),
          TNGO_BROADCAST_CAPTURE_OWNER_EMAIL: OWNER,
        };
        const cryptoHelpers = await load("lib/server/crypto.ts");
        const coordinator = await load("lib/server/broadcast-original-capture.ts", cryptoHelpers);
        const storage = await load("lib/server/broadcast-capture-storage.ts", cryptoHelpers);
        const bridge = await load("lib/server/broadcast-capture-bridge.ts", {
          ...coordinator,
          ...storage,
          ...cryptoHelpers,
        });
        control = await load("lib/server/broadcast-capture-control.ts", {
          ...bridge,
          ...cryptoHelpers,
          startBroadcast: dependencies.startBroadcast,
          stopAndVerifyBroadcast: dependencies.stopAndVerifyBroadcast,
        });
        Object.assign(dependencies, control);
        captureRoute = await load("app/api/internal/broadcast-capture/route.ts", {
          ...dependencies,
          ...bridge,
          ...control,
          ...(await load("lib/server/json-body.ts")),
          ...(await load("lib/server/media-recovery-auth.ts", { timingSafeEqual })),
        });
        spoolRoot = await mkdtemp(path.join(tmpdir(), "tngo-route-capture-"));
        t.after(() => rm(spoolRoot, { recursive: true, force: true }));
      }
      const collection = await loadRoute("app/api/studio/broadcasts/route.ts", dependencies);
      const action = await loadRoute("app/api/studio/broadcasts/[eventId]/route.ts", dependencies);
      const reveal = await loadRoute(
        "app/api/studio/broadcasts/[eventId]/ingest/route.ts",
        dependencies,
      );
      const revoke = await loadRoute(
        "app/api/studio/broadcasts/destinations/[destinationId]/route.ts",
        dependencies,
      );
      const publicProfiles = await loadRoute("app/api/v1/tngo-socials/route.ts", dependencies);

      const unauthenticated = await collection.POST(
        jsonRequest("/api/studio/broadcasts", { action: "initialize_profiles" }, { owner: false }),
      );
      assert.equal(unauthenticated.status, 401);
      const unauthenticatedList = await collection.GET(
        new Request("https://tngo.tv/api/studio/broadcasts"),
      );
      assert.equal(unauthenticatedList.status, 401);
      const crossOrigin = await collection.POST(
        jsonRequest(
          "/api/studio/broadcasts",
          { action: "initialize_profiles" },
          { origin: "https://example.com" },
        ),
      );
      assert.equal(crossOrigin.status, 403);
      const overBound = await collection.POST(
        jsonRequest("/api/studio/broadcasts", {
          action: "initialize_profiles",
          padding: "x".repeat(66_000),
        }),
      );
      assert.equal(overBound.status, 400);
      const unknownField = await collection.POST(
        jsonRequest("/api/studio/broadcasts", { action: "initialize_profiles", unexpected: true }),
      );
      assert.equal(unknownField.status, 400);

      let response = await collection.POST(
        jsonRequest("/api/studio/broadcasts", { action: "initialize_profiles" }),
      );
      assert.equal(response.status, 200);
      let profiles = (
        await db
          .prepare(
            "SELECT id,provider,profile_url AS profileUrl,visibility,version FROM channel_social_links ORDER BY provider",
          )
          .all()
      ).results;
      assert.deepEqual(
        profiles.map((profile) => profile.provider),
        ["facebook", "instagram", "x", "youtube"],
      );
      const youtube = profiles.find((profile) => profile.provider === "youtube");
      response = await collection.POST(
        jsonRequest("/api/studio/broadcasts", {
          action: "update_profile",
          profileId: youtube.id,
          profileUrl: "https://www.youtube.com/@tngotv-edited",
          visibility: "hidden",
          version: youtube.version,
        }),
      );
      assert.equal(response.status, 200);
      response = await collection.POST(
        jsonRequest("/api/studio/broadcasts", { action: "initialize_profiles" }),
      );
      assert.equal(response.status, 200);
      const preserved = await db
        .prepare(
          "SELECT profile_url AS profileUrl,visibility,version FROM channel_social_links WHERE id=?",
        )
        .bind(youtube.id)
        .first();
      assert.deepEqual(
        { ...preserved },
        { profileUrl: "https://www.youtube.com/@tngotv-edited", visibility: "hidden", version: 2 },
      );
      response = await collection.POST(
        jsonRequest("/api/studio/broadcasts", {
          action: "update_profile",
          profileId: youtube.id,
          profileUrl: "https://www.youtube.com/@tngotv",
          visibility: "public",
          version: 2,
        }),
      );
      assert.equal(response.status, 200);
      const publicProjection = await body(await publicProfiles.GET());
      assert.deepEqual(
        publicProjection.profiles.map((profile) => profile.profileUrl),
        [
          "https://www.youtube.com/@tngotv",
          "https://www.instagram.com/tngo.tv",
          "https://x.com/officialtngo",
          "https://www.facebook.com/tngotv",
        ],
      );

      const unavailable = await collection.POST(
        jsonRequest("/api/studio/broadcasts", {
          action: "create_destination",
          provider: "instagram",
          name: "Instagram",
          url: "rtmps://live-upload.instagram.com:443/live2",
          streamKey: "private-key",
          policyAcknowledged: true,
        }),
      );
      assert.equal(unavailable.status, 400);
      assert.equal((await body(unavailable)).code, "BROADCAST_PROVIDER_ENDPOINT_UNAVAILABLE");

      response = await collection.POST(
        jsonRequest("/api/studio/broadcasts", {
          action: "create_destination",
          provider: "youtube",
          name: "YouTube",
          url: "rtmps://a.rtmps.youtube.com:443/live2",
          streamKey: "private-key",
          policyAcknowledged: true,
        }),
      );
      assert.equal(response.status, 201);
      const destination = (await body(response)).destination;
      const publicDestination = await db
        .prepare(
          "SELECT rtmps_url_redacted AS endpoint,status FROM broadcast_destinations WHERE id=?",
        )
        .bind(destination.id)
        .first();
      assert.deepEqual(
        { ...publicDestination },
        { endpoint: "rtmps://a.rtmps.youtube.com/…", status: "disabled" },
      );
      const ownerList = await collection.GET(
        new Request("https://tngo.tv/api/studio/broadcasts", {
          headers: { "x-test-owner": OWNER },
        }),
      );
      assert.equal(ownerList.status, 200);
      assert.doesNotMatch(
        JSON.stringify(await body(ownerList)),
        /private-key|private-ingest|ciphertext/i,
      );

      const destinationIds = [destination.id];
      // Schema-valid synthetic X destination; endpoint provisioning stays disabled.
      // This exercises route cardinality with fake provider/secret adapters only.
      if (destinationCount > 1) {
        const id = `broadcast_destination_${crypto.randomUUID()}`;
        const secret = await dependencies.prepareChannelSecret({
          actor: OWNER,
          channelId: "channel_tngo_originals",
          subjectType: "distribution_destination",
          subjectId: id,
          purpose: "rtmp_stream_key",
          provider: "x",
          value: { url: "rtmps://fixture.invalid/live", streamKey: "synthetic-only" },
        });
        await db.batch([
          db
            .prepare(
              "INSERT INTO broadcast_secret_subjects (id,organization_id,channel_id,subject_type,purpose,created_by,created_at) VALUES (?,'org_tngo','channel_tngo_originals','distribution_destination','rtmp_stream_key',?,'now')",
            )
            .bind(id, OWNER),
          dependencies.channelSecretInsertStatement(db, secret),
          db
            .prepare(
              "INSERT INTO broadcast_destinations (id,organization_id,channel_id,provider,name,rtmps_url_redacted,secret_id,secret_version,status,policy_acknowledged,created_by,updated_by,created_at,updated_at) VALUES (?,'org_tngo','channel_tngo_originals','x','Synthetic second provider','rtmps://fixture.invalid',?,1,'disabled',1,?,?,'now','now')",
            )
            .bind(id, secret.id, OWNER, OWNER),
        ]);
        destinationIds.push(id);
      }
      response = await collection.POST(
        jsonRequest("/api/studio/broadcasts", {
          action: "create_event",
          title: "Private rehearsal",
          sourceType: "live_encoder",
          contentPolicy: "general",
          destinationIds,
          policyAcknowledged: true,
          idempotencyKey: "create_rehearsal_0001",
        }),
      );
      assert.equal(response.status, 201);
      const eventId = (await body(response)).event.id;
      const context = { params: Promise.resolve({ eventId }) };

      const invalidVersion = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "prepare",
          version: "1",
          idempotencyKey: "prepare_rehearsal_01",
        }),
        context,
      );
      assert.equal(invalidVersion.status, 400);
      const invalidActionShape = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "prepare",
          version: 1,
          idempotencyKey: "prepare_rehearsal_01",
          unexpected: true,
        }),
        context,
      );
      assert.equal(invalidActionShape.status, 400);
      assert.equal(providerCalls.length, 0);

      const prepareRequest = () =>
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "prepare",
          version: 1,
          idempotencyKey: "prepare_rehearsal_01",
        });
      const [firstPrepare, racingPrepare] = await Promise.all([
        action.POST(prepareRequest(), context),
        action.POST(
          jsonRequest(`/api/studio/broadcasts/${eventId}`, {
            action: "prepare",
            version: 1,
            idempotencyKey: "prepare_rehearsal_02",
          }),
          context,
        ),
      ]);
      assert.deepEqual([firstPrepare.status, racingPrepare.status].sort(), [200, 400]);
      assert.equal(
        providerCalls.filter((call) => call[0] === "prepare").length,
        1,
        "the losing handler never reaches the provider",
      );
      let event = await db
        .prepare(
          "SELECT status,version,ingest_secret_id AS ingestSecretId FROM broadcast_events WHERE id=?",
        )
        .bind(eventId)
        .first();
      assert.equal(event.status, "prepared");
      assert.ok(event.ingestSecretId);

      response = await reveal.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}/ingest`, {
          confirm: true,
          version: event.version,
        }),
        context,
      );
      assert.equal(response.status, captureEnabled ? 409 : 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      if (!captureEnabled)
        assert.deepEqual((await body(response)).ingest, {
          url: "rtmps://live.cloudflare.com/live",
          streamKey: "private-ingest",
        });
      const rejectedReveal = await reveal.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}/ingest`, {
          confirm: false,
          version: event.version,
        }),
        context,
      );
      assert.equal(rejectedReveal.status, 400);

      response = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "arm",
          version: event.version,
          idempotencyKey: "arm_rehearsal_000001",
        }),
        context,
      );
      assert.equal(response.status, 200);
      event = await db
        .prepare("SELECT status,version FROM broadcast_events WHERE id=?")
        .bind(eventId)
        .first();
      response = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "start",
          version: event.version,
          idempotencyKey: "start_rehearsal_0001",
        }),
        context,
      );
      assert.equal(response.status, 200);
      event = await db
        .prepare("SELECT status,version FROM broadcast_events WHERE id=?")
        .bind(eventId)
        .first();
      if (captureEnabled) {
        assert.equal(event.status, "starting");
        assert.equal(
          providerCalls.some((call) => call[0] === "start"),
          false,
          "no provider start before custody",
        );
        const { reservation: claim } = await control.pendingBroadcastCapture({
          db,
          bucket: dependencies.env.BUCKET,
          actor: OWNER,
        });
        assert.ok(claim);
        const client = createBroadcastCaptureClient({
          claim,
          token: dependencies.env.TNGO_BROADCAST_CAPTURE_TOKEN,
          spoolRoot,
          startOnFirstSegment: true,
          fetcher: (url, init) => captureRoute.POST(new Request(url, init)),
        });
        const result = await executeSupervisedBroadcastCapture({
          coordinator: client,
          claim,
          spoolRoot,
          source: Readable.from([Buffer.alloc(1024 * 1024 + 9, 5)]),
          openSink: async () => ({
            write: async (bytes) => {
              assert.ok(bytes.length);
              assert.ok(providerCalls.some((call) => call[0] === "start"));
            },
            close: async () => {},
            abort: async () => {},
          }),
        });
        assert.equal(result.status, "source_eof");
        event = await db
          .prepare("SELECT status,version FROM broadcast_events WHERE id=?")
          .bind(eventId)
          .first();
      }
      assert.equal(event.status, "forwarding");

      const reservedRevoke = await revoke.DELETE(
        new Request(
          `https://tngo.tv/api/studio/broadcasts/destinations/${destination.id}?version=${destination.version}`,
          {
            method: "DELETE",
            headers: {
              origin: "https://tngo.tv",
              "x-test-owner": OWNER,
              "idempotency-key": "revoke_reserved_0001",
            },
          },
        ),
        { params: Promise.resolve({ destinationId: destination.id }) },
      );
      assert.equal(reservedRevoke.status, 409);

      failStopVerification = true;
      response = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "stop",
          version: event.version,
          idempotencyKey: "stop_rehearsal_00001",
        }),
        context,
      );
      assert.equal(response.status, 400);
      event = await db
        .prepare("SELECT status,version FROM broadcast_events WHERE id=?")
        .bind(eventId)
        .first();
      assert.equal(event.status, "stop_pending");
      assert.ok(
        (
          await db
            .prepare(
              "SELECT active_event_id AS activeEventId FROM broadcast_destinations WHERE id=?",
            )
            .bind(destination.id)
            .first()
        ).activeEventId,
        "failed stop retains the destination reservation",
      );

      failStopVerification = false;
      response = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "reconcile",
          version: event.version,
          idempotencyKey: "reconcile_stop_0001",
        }),
        context,
      );
      assert.equal(response.status, 200);
      event = await db
        .prepare("SELECT status,version FROM broadcast_events WHERE id=?")
        .bind(eventId)
        .first();
      assert.equal(event.status, "stopped");
      assert.equal(
        (
          await db
            .prepare(
              "SELECT active_event_id AS activeEventId FROM broadcast_destinations WHERE id=?",
            )
            .bind(destination.id)
            .first()
        ).activeEventId,
        null,
      );

      assert.equal(
        (
          await db
            .prepare(
              "SELECT COUNT(*) AS n FROM broadcast_destinations WHERE active_event_id=? OR active_operation_key IS NOT NULL",
            )
            .bind(eventId)
            .first()
        ).n,
        0,
      );
      for (const id of destinationIds.slice(1)) {
        const { version } = await db
          .prepare("SELECT version FROM broadcast_destinations WHERE id=?")
          .bind(id)
          .first();
        const removed = await revoke.DELETE(
          new Request(
            `https://tngo.tv/api/studio/broadcasts/destinations/${id}?version=${version}`,
            {
              method: "DELETE",
              headers: {
                origin: "https://tngo.tv",
                "x-test-owner": OWNER,
                "idempotency-key": "revoke_extra_destination",
              },
            },
          ),
          { params: Promise.resolve({ destinationId: id }) },
        );
        assert.equal(removed.status, 200);
      }
      const providerCount = providerCalls.length;
      const replay = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "reconcile",
          version: event.version - 2,
          idempotencyKey: "reconcile_stop_0001",
        }),
        context,
      );
      assert.equal(replay.status, 200);
      assert.equal((await body(replay)).replayed, true);
      assert.equal(providerCalls.length, providerCount);
      const mismatch = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${eventId}`, {
          action: "stop",
          version: event.version,
          idempotencyKey: "reconcile_stop_0001",
        }),
        context,
      );
      assert.equal(mismatch.status, 409);

      const destinationVersion = (
        await db
          .prepare("SELECT version FROM broadcast_destinations WHERE id=?")
          .bind(destination.id)
          .first()
      ).version;
      response = await revoke.DELETE(
        new Request(
          `https://tngo.tv/api/studio/broadcasts/destinations/${destination.id}?version=${destinationVersion}`,
          {
            method: "DELETE",
            headers: {
              origin: "https://tngo.tv",
              "x-test-owner": OWNER,
              "idempotency-key": "revoke_destination_01",
            },
          },
        ),
        { params: Promise.resolve({ destinationId: destination.id }) },
      );
      assert.equal(response.status, 200);
      assert.equal(
        (
          await db
            .prepare("SELECT status FROM broadcast_destinations WHERE id=?")
            .bind(destination.id)
            .first()
        ).status,
        "revoked",
      );
      assert.ok(
        (
          await db
            .prepare(
              "SELECT destroyed_at AS destroyedAt FROM channel_secret_versions WHERE id=(SELECT secret_id FROM broadcast_destinations WHERE id=?)",
            )
            .bind(destination.id)
            .first()
        ).destroyedAt,
      );

      response = await collection.POST(
        jsonRequest("/api/studio/broadcasts", {
          action: "create_destination",
          provider: "youtube",
          name: "YouTube recovery",
          url: "rtmps://b.rtmps.youtube.com:443/live2?backup=1",
          streamKey: "private-key-two",
          policyAcknowledged: true,
        }),
      );
      const recoveryDestination = (await body(response)).destination;
      response = await collection.POST(
        jsonRequest("/api/studio/broadcasts", {
          action: "create_event",
          title: "Ambiguous provider recovery",
          sourceType: "live_encoder",
          contentPolicy: "general",
          destinationIds: [recoveryDestination.id],
          policyAcknowledged: true,
          idempotencyKey: "create_recovery_00001",
        }),
      );
      const recoveryEventId = (await body(response)).event.id;
      const recoveryContext = { params: Promise.resolve({ eventId: recoveryEventId }) };
      failProvisionAfterAllocation = true;
      response = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${recoveryEventId}`, {
          action: "prepare",
          version: 1,
          idempotencyKey: "recover_allocation_01",
        }),
        recoveryContext,
      );
      assert.equal(response.status, 400);
      let recoveryEvent = await db
        .prepare(
          "SELECT status,version,cloudflare_input_id AS inputUid FROM broadcast_events WHERE id=?",
        )
        .bind(recoveryEventId)
        .first();
      assert.deepEqual(
        { status: recoveryEvent.status, inputUid: recoveryEvent.inputUid },
        { status: "error", inputUid: null },
      );
      failProvisionAfterAllocation = false;
      response = await action.POST(
        jsonRequest(`/api/studio/broadcasts/${recoveryEventId}`, {
          action: "reconcile",
          version: recoveryEvent.version,
          idempotencyKey: "reconcile_provider_01",
        }),
        recoveryContext,
      );
      assert.equal(response.status, 200);
      recoveryEvent = await db
        .prepare("SELECT status,cloudflare_input_id AS inputUid FROM broadcast_events WHERE id=?")
        .bind(recoveryEventId)
        .first();
      assert.deepEqual({ ...recoveryEvent }, { status: "stopped", inputUid: INPUT_UID });

      assert.ok(audits.some((entry) => entry.action === "broadcast.profiles_initialized"));
      assert.ok(audits.some((entry) => entry.action === "broadcast.profile_updated"));
      if (!captureEnabled)
        assert.ok(audits.some((entry) => entry.action === "broadcast.ingest_revealed"));
      assert.ok(audits.some((entry) => entry.action === "broadcast.destination_revoked"));
      assert.ok(audits.some((entry) => entry.action === "broadcast.start"));
      assert.ok(providerCalls.some((call) => call[0] === "start"));
      assert.ok(providerCalls.some((call) => call[0] === "stop"));
      db.raw.close();
    });
