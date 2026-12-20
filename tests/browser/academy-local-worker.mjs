// A fresh instance of the compiled application for each paid-course walk.
// Only Stripe uses a remote service. Session verification, video uploads and
// signed playback run against disposable identity and media provider fixtures.
import { browserProvider } from "../../scripts/local-sessions.mjs";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createWorker, textBindings } from "../support/miniflare.mjs";
import { EnvHttpProxyAgent } from "undici";
import { fromBuffer } from "yauzl-promise";

const roles = ["instructor", "owner", "learner"];
const issuer = "local.clerk.accounts.dev";
const keyId = "localSigningKey";

async function seedDatabase(path, paidLearner) {
  const database = new DatabaseSync(path);
  try {
    database.exec("PRAGMA foreign_keys=ON");
    for (const file of (await readdir("drizzle")).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()) {
      database.exec(await readFile(join("drizzle", file), "utf8"));
    }
    // Only the role memberships are seeded. The browser creates the course,
    // lessons, reviewed snapshots, order, enrolment, progress and certificate.
    database.exec(`INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform');
      INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status)
        VALUES('owner','org_tngo','owner@tngo.test','clerk:user_owner','owner','active');
      INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status)
        VALUES('instructor','org_tngo','instructor','Instructor','instructor','verified','active');
      INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by)
        VALUES('instructor','org_tngo','active','channel_media_terms_v1','owner@tngo.test','owner@tngo.test');`);
    database
      .prepare(
        `INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at)
      VALUES('invite','org_tngo','instructor','instructor@tngo.test','brand_editor',?,'accepted','2099-01-01','owner@tngo.test','instructor@tngo.test',CURRENT_TIMESTAMP)`,
      )
      .run(randomBytes(32).toString("hex"));
    database.exec(`INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at)
      VALUES('member','org_tngo','instructor','instructor@tngo.test','clerk:user_instructor','brand_editor','active','invite','owner@tngo.test',CURRENT_TIMESTAMP,'owner@tngo.test',CURRENT_TIMESTAMP)`);
    if (paidLearner) {
      // T6 starts with an invited, paid, verified member. Enrollment, lessons
      // and the certificate still have to be earned through the application.
      const account = "clerk:user_learner";
      database
        .prepare(
          `INSERT INTO invitations
        (id,email,role,token_hash,status,expires_at,invited_by,accepted_user_id,accepted_at,claim_id,created_at,updated_at)
        VALUES('local_learner_invite','learner@tngo.test','viewer',?,'accepted','2099-01-01','owner@tngo.test',?,CURRENT_TIMESTAMP,'local_learner_claim',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        )
        .run(randomBytes(32).toString("hex"), account);
      database
        .prepare(
          `INSERT INTO memberships(account_user_id,status,current_period_end,cancel_at_period_end,stripe_customer_id,stripe_subscription_id,stripe_event_created,version)
        VALUES(?,'active','2099-01-01',0,'cus_locallearner','sub_locallearner',0,1)`,
        )
        .run(account);
      database
        .prepare(
          "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES(?,'Local learner',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        )
        .run(account);
      database
        .prepare(
          `INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at)
        VALUES(?,'approved',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'clerk:user_owner','assisted_identity_review','fixture','2099-01-01')`,
        )
        .run(account);
    }
    assert.deepEqual(database.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    database.close();
  }
}

async function stageLibraries(bucket) {
  const release = JSON.parse(await readFile("lib/server/h5p/release.json", "utf8"));
  const prefix = "academy/h5p/libraries/" + release.id + "/";
  const archive = await fromBuffer(await readFile("vendor/h5p/runtime.zip"), {
    validateFilenames: true,
    validateEntrySizes: true,
  });
  try {
    for await (const entry of archive) {
      assert.ok(entry.filename.startsWith(prefix));
      const parts = entry.filename.slice(prefix.length).split("/");
      const file =
        parts[0] === "framework"
          ? release.framework[parts[1]].files[parts.slice(2).join("/")]
          : release.libraries[parts[0]].files[parts.slice(1).join("/")];
      const chunks = [];
      for await (const chunk of await entry.openReadStream()) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      assert.equal(bytes.length, file.size);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
      await bucket.put(entry.filename, bytes);
    }
  } finally {
    await archive.close();
  }
}

export async function startAcademyWorker({ forwardStripe = true, paidLearner = false } = {}) {
  let origin;
  const vaultToken = randomBytes(24).toString("hex");
  const vaultedContacts = [];
  const root = resolve("dist/server");
  const config = JSON.parse(await readFile(join(root, "wrangler.json"), "utf8"));
  assert.equal(config.d1_databases[0].database_id, "00000000-0000-4000-8000-000000000000");
  assert.deepEqual(config.vars, {});
  const { STRIPE_TEST_SECRET_KEY, STRIPE_TEST_PUBLISHABLE_KEY, STRIPE_TEST_WEBHOOK_SECRET } =
    forwardStripe ? process.env : {};
  if (STRIPE_TEST_SECRET_KEY) assert.ok(STRIPE_TEST_SECRET_KEY.startsWith("sk_test_"));
  if (STRIPE_TEST_PUBLISHABLE_KEY) assert.ok(STRIPE_TEST_PUBLISHABLE_KEY.startsWith("pk_test_"));
  const stripe = Object.fromEntries(
    Object.entries({
      STRIPE_TEST_SECRET_KEY,
      STRIPE_TEST_PUBLISHABLE_KEY,
      STRIPE_TEST_WEBHOOK_SECRET,
    }).filter(([, value]) => value),
  );
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: keyId, use: "sig", alg: "RS256" };
  const uploads = new Map();
  const directory = await mkdtemp(join(tmpdir(), "academy-paid-"));
  const video = resolve("tests/fixtures/media/film-1920x1080.mp4");
  const hlsDirectory = resolve("tests/fixtures/media/academy-hls");
  const stripeDispatcher = new EnvHttpProxyAgent();
  let worker;
  async function close() {
    try {
      await worker?.dispose();
    } finally {
      await stripeDispatcher.close();
      await rm(directory, { recursive: true, force: true });
    }
  }
  try {
    const clip = await readFile(video);
    const mediaOrigin = "https://stream.mux.com";
    const playlist = (await readFile(join(hlsDirectory, "clip.m3u8"), "utf8")).replace(
      /^segment\d+\.mpegts$/gm,
      (file) => mediaOrigin + "/" + file,
    );
    const files = (await readdir(root, { recursive: true })).filter(
      (f) => f.endsWith(".js") && f !== "index.js",
    );
    worker = createWorker(
      {
        compatibilityDate: config.compatibility_date,
        compatibilityFlags: config.compatibility_flags,
        manifest: {
          mainModule: "index.js",
          modulesRoot: root,
          modules: Object.fromEntries(
            await Promise.all(
              ["index.js", ...files].map(async (f) => [
                f,
                { type: "esm", contents: await readFile(join(root, f), "utf8") },
              ]),
            ),
          ),
        },
        assets: { directory: resolve("dist/client"), hasUserWorker: true },
        env: {
          DB: { type: "d1", id: config.d1_databases[0].database_id },
          BUCKET: { type: "r2", name: "local-academy" },
          ASSETS: { type: "assets" },
          ...textBindings({
            TNGO_VAULT_URL: "https://vault.academy.test",
            TNGO_VAULT_INGEST_TOKEN: vaultToken,
            ...stripe,
            STRIPE_TEST_CHECKOUT_ENABLED: "true",
            MUX_TOKEN_ID: "local",
            MUX_TOKEN_SECRET: "local",
            MUX_SIGNING_KEY_ID: keyId,
            MUX_SIGNING_PRIVATE_KEY: privateKey
              .export({ type: "pkcs8", format: "der" })
              .toString("base64"),
            TNGO_CLERK_ENABLED: "true",
            TNGO_CLERK_OWNER_USER_ID: "user_owner",
            CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from(issuer + "$").toString("base64"),
            CLERK_SECRET_KEY: "sk_test_" + randomBytes(24).toString("hex"),
          }),
        },
      },
      {
        host: "127.0.0.1",
        port: 0,
        resourcePersistencePath: directory,
        dev: {
          outboundService: {
            type: "fetcher",
            handler: async (req) => {
              const url = new URL(req.url);
              if (url.origin === "https://vault.academy.test") {
                assert.equal(url.pathname, "/v1/tngo-vault/contacts");
                assert.equal(req.method, "POST");
                assert.equal(req.headers.get("authorization"), `Bearer ${vaultToken}`);
                const contact = await req.json();
                assert.equal(contact.termsAccepted, true);
                assert.equal(contact.termsVersion, "2026-12-20");
                assert.match(contact.accountUserId, /^clerk:user_(learner|instructor)$/);
                assert.match(contact.email, /^(learner|instructor)@tngo\.test$/);
                assert.match(contact.phoneNumber, /^\+[1-9][0-9]{6,14}$/);
                vaultedContacts.push(contact);
                return Response.json({ vaulted: true });
              }
              if (url.origin === "https://api.stripe.com" && STRIPE_TEST_SECRET_KEY) {
                // The fetch client frames the buffered Worker body on the upstream connection.
                const headers = new Headers(req.headers);
                headers.delete("content-length");
                headers.delete("transfer-encoding");
                return fetch(url, {
                  dispatcher: stripeDispatcher,
                  method: req.method,
                  headers,
                  redirect: "error",
                  body: req.body ? await req.arrayBuffer() : undefined,
                });
              }
              if (url.origin === "https://api.clerk.com") {
                if (url.pathname === "/v1/jwks") return Response.json({ keys: [jwk] });
                const role = roles.find((r) => url.pathname === "/v1/users/user_" + r);
                if (role)
                  return Response.json({
                    object: "user",
                    id: "user_" + role,
                    first_name: role,
                    primary_email_address_id: "email",
                    email_addresses: [
                      {
                        id: "email",
                        linked_to: [],
                        email_address: role + "@tngo.test",
                        verification: { status: "verified" },
                      },
                    ],
                  });
              }
              if (url.origin === "https://api.mux.com") {
                if (req.method === "POST" && url.pathname === "/video/v1/uploads") {
                  const settings = (await req.json()).new_asset_settings;
                  assert.deepEqual(settings.playback_policies, ["signed"]);
                  const id = randomBytes(16).toString("hex");
                  uploads.set(id, { received: false, passthrough: settings.passthrough });
                  return Response.json({ data: { id, url: origin + "/local-video-upload/" + id } });
                }
                const id = url.pathname.split("/").at(-1);
                const upload = uploads.get(id);
                if (upload && req.method === "GET" && url.pathname === "/video/v1/uploads/" + id) {
                  return Response.json({ data: { id, asset_id: upload.received ? id : null } });
                }
                if (upload?.received && url.pathname === "/video/v1/assets/" + id) {
                  return Response.json({
                    data: {
                      id,
                      status: "ready",
                      passthrough: upload.passthrough,
                      duration: 10,
                      aspect_ratio: "16:9",
                      playback_ids: [{ id, policy: "signed" }],
                    },
                  });
                }
              }
              return new Response(null, { status: 404 });
            },
          },
        },
      },
    );
    origin = (await worker.ready).origin;
    await (
      await worker.getD1Database("DB")
    )
      .prepare("CREATE TABLE local_fixture(id INTEGER)")
      .run();
    const d1Dir = join(directory, "d1/miniflare-D1DatabaseObject");
    const databases = (await readdir(d1Dir)).filter(
      (f) => f.endsWith(".sqlite") && f !== "metadata.sqlite",
    );
    assert.equal(databases.length, 1);
    const databasePath = join(d1Dir, databases[0]);
    await seedDatabase(databasePath, paidLearner);
    await stageLibraries(await worker.getR2Bucket("BUCKET"));

    async function serveManifest(route, url) {
      const id = url.pathname.slice(1, -5);
      const [header, claims, signature] = (url.searchParams.get("token") || "").split(".");
      assert.ok(uploads.get(id)?.received && signature);
      assert.ok(
        verify(
          "RSA-SHA256",
          Buffer.from(header + "." + claims),
          publicKey,
          Buffer.from(signature, "base64url"),
        ),
      );
      const { sub, aud, exp } = JSON.parse(Buffer.from(claims, "base64url"));
      assert.ok(sub === id && aud === "v" && exp > Date.now() / 1000);
      await route.fulfill({
        contentType: "application/vnd.apple.mpegurl",
        headers: { "access-control-allow-origin": origin },
        body: playlist,
      });
    }
    async function configureContext(context, role) {
      assert.ok(roles.includes(role));
      const iat = Math.floor(Date.now() / 1000);
      const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const head = encode({ alg: "RS256", typ: "JWT", kid: keyId });
      const claims = encode({
        iss: "https://" + issuer,
        azp: origin,
        sub: "user_" + role,
        sid: "sess_" + role,
        iat,
        nbf: iat - 1,
        exp: iat + 3600,
      });
      const token =
        head +
        "." +
        claims +
        "." +
        sign("RSA-SHA256", Buffer.from(head + "." + claims), privateKey).toString("base64url");
      await context.addCookies(
        Object.entries({
          __session: token,
          __client_uat: String(iat),
          __clerk_db_jwt: "local",
        }).map(([name, value]) => ({
          name,
          value,
          url: origin,
          httpOnly: true,
          sameSite: "Lax",
        })),
      );
      await context.addInitScript(browserProvider, {
        origin,
        id: "user_" + role,
        sid: "sess_" + role,
        email: role + "@tngo.test",
        claims: JSON.parse(Buffer.from(claims, "base64url")),
      });
      await context.route("https://" + issuer + "/**", (route) => route.abort());
      await context.route(origin + "/local-video-upload/*", async (route) => {
        const upload = uploads.get(new URL(route.request().url()).pathname.split("/").at(-1));
        assert.ok(
          upload &&
            route.request().method() === "PUT" &&
            route.request().postDataBuffer()?.equals(clip),
        );
        upload.received = true;
        await route.fulfill({ status: 200, body: "" });
      });
      await context.route(origin + "/api/academy/h5p-video/*", async (route) => {
        const response = await context.request.get(route.request().url(), { maxRedirects: 0 });
        assert.equal(response.status(), 302);
        const target = new URL(response.headers().location);
        assert.equal(target.origin, mediaOrigin);
        await serveManifest(route, target);
      });
      await context.route(mediaOrigin + "/**", async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith(".m3u8")) return serveManifest(route, url);
        if (!/^\/segment\d+\.mpegts$/.test(url.pathname)) return route.fulfill({ status: 404 });
        await route.fulfill({
          contentType: "video/mp2t",
          headers: { "access-control-allow-origin": origin },
          body: await readFile(join(hlsDirectory, url.pathname.slice(1))),
        });
      });
    }
    return { origin, video, databasePath, configureContext, vaultedContacts, close };
  } catch (error) {
    await close();
    throw error;
  }
}
