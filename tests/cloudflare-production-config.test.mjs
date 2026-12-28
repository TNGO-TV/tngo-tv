// The production release config: only production bindings,
// no routes (tngo.tv's routes and domains are left as they are), images kept.
import assert from "node:assert/strict";
import test from "node:test";
import { toProductionConfig, assertProduction } from "../scripts/cloudflare-production-config.mjs";

const built = {
  name: "site",
  main: "index.js",
  compatibility_flags: ["nodejs_compat"],
  assets: { directory: "client" },
  d1_databases: [
    {
      binding: "DB",
      database_name: "site-creator-d1",
      database_id: "00000000-0000-4000-8000-000000000000",
      migrations_dir: "drizzle",
    },
  ],
  r2_buckets: [{ binding: "BUCKET", bucket_name: "site-creator-r2" }],
  routes: [{ pattern: "x.example" }],
};

test("production config points at tngo.tv's own database, bucket and images, with no routes", () => {
  const out = toProductionConfig(built);
  assert.equal(out.name, "tngo-tv");
  assert.deepEqual(out.d1_databases, [
    {
      binding: "DB",
      database_name: "tngo-tv",
      database_id: "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5",
    },
  ]);
  assert.deepEqual(out.r2_buckets, [
    { binding: "BUCKET", bucket_name: "tngo-tv" },
    { binding: "TNGO_STUDIO_EXPORTS", bucket_name: "tngo-studio" },
  ]);
  assert.deepEqual(out.images, { binding: "IMAGES" });
  assert.equal(out.routes, undefined);
  assert.deepEqual(out.vars, { TNGO_E2EE_ENABLED: "true" });
  assert.deepEqual(out.durable_objects.bindings, [
    { name: "TRIGGER_AUTH_STATE", class_name: "TriggerAuthState" },
    { name: "CHAT_LOG", class_name: "ChatLog" },
  ]);
  assert.deepEqual(out.migrations, [
    { tag: "v1-e2ee-relay", new_sqlite_classes: ["EphemeralMessageRelay"] },
    { tag: "v2-trigger-auth-state", new_sqlite_classes: ["TriggerAuthState"] },
    { tag: "v3-chat-log", new_sqlite_classes: ["ChatLog"] },
  ]);
  assert.throws(
    () =>
      assertProduction({
        ...out,
        durable_objects: {
          bindings: [{ name: "CHAT_LOG", class_name: "ChatLog" }],
        },
      }),
    /TRIGGER_AUTH_STATE/,
  );
  // Each deploy replaces dashboard settings, so Smart Placement must be in the config.
  assert.deepEqual(out.placement, { mode: "smart" });
  assert.throws(() => assertProduction({ ...out, placement: undefined }), /Smart Placement/);
});

test("production config sends email only from no-reply@tngo.tv", () => {
  const out = toProductionConfig(built);
  assert.deepEqual(out.send_email, [
    { name: "EMAIL", allowed_sender_addresses: ["no-reply@tngo.tv"] },
  ]);
  assert.throws(() => assertProduction({ ...out, send_email: [] }), /EMAIL binding/);
  assert.throws(
    () =>
      assertProduction({
        ...out,
        send_email: [{ name: "EMAIL", allowed_sender_addresses: ["x@tngo.tv"] }],
      }),
    /EMAIL binding/,
  );
});

test("production isolates Studio exports and rejects ambiguous or cross-environment R2 access", () => {
  const out = toProductionConfig(built);
  const [archive, studio] = out.r2_buckets;
  assert.deepEqual(toProductionConfig(out).r2_buckets, out.r2_buckets);
  assert.deepEqual(built.r2_buckets, [{ binding: "BUCKET", bucket_name: "site-creator-r2" }]);
  assert.throws(() => assertProduction({ ...out, r2_buckets: [archive] }), /R2/);
  for (const r2_buckets of [
    [archive, studio, studio],
    [archive, archive, studio],
    [archive, { ...studio, bucket_name: "tngo-tv" }],
    [archive, { ...studio, bucket_name: "tngo-studio-test" }],
    [archive, { ...studio, preview_bucket_name: "tngo-studio-test" }],
    [archive, studio, { binding: "EXTRA", bucket_name: "tngo-studio" }],
  ]) {
    assert.throws(() => assertProduction({ ...out, r2_buckets }), /R2/);
    assert.throws(() => toProductionConfig({ ...built, r2_buckets }), /R2/);
  }
});
