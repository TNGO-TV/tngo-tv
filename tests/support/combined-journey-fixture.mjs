import { fixtureRequire } from "./fixture-logger.mjs";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
import { insert } from "../helpers/studios-fixture.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const nodeRequire = createRequire(import.meta.url);
const origin = "https://tngo.tv";

export async function responseBody(response, status = 200) {
  assert.equal(response.status, status, await response.clone().text());
  return response.json();
}

// One cache executes the real import graph, including exactly one AsyncLocalStorage
// customer context. Only bindings and explicit Clerk/Stripe provider edges are fixtures.
export function createCombinedInvitationJourney(t) {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const name of readdirSync(resolve(root, "drizzle"))
    .filter((name) => /^\d.*\.sql$/.test(name))
    .sort()) {
    raw.exec(readFileSync(resolve(root, "drizzle", name), "utf8"));
  }
  const network = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (...args) => {
    network.push(String(args[0]));
    throw Error("Unexpected network call in isolated combined journey");
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    raw.close();
    assert.deepEqual(network, []);
  });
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
      return { success: true, results: raw.prepare(this.sql).all(...this.args) };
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
    prepare: (sql) => new Statement(sql),
    withSession(hint) {
      assert.equal(hint, "first-primary");
      return db;
    },
    batch(statements) {
      const result = tail.then(async () => {
        raw.exec("BEGIN IMMEDIATE");
        try {
          const responses = [];
          for (const statement of statements) responses.push(await statement.run());
          raw.exec("COMMIT");
          return responses;
        } catch (error) {
          raw.exec("ROLLBACK");
          throw error;
        }
      });
      tail = result.catch(() => {});
      return result;
    },
  };
  let bucketSequence = 0;
  const objects = new Map();
  const bucket = {
    async get(key) {
      const entry = objects.get(key);
      if (!entry) return null;
      return {
        size: Buffer.byteLength(entry.body),
        etag: entry.etag,
        uploaded: new Date(),
        json: async () => JSON.parse(entry.body),
        text: async () => entry.body,
      };
    },
    async put(key, body, options = {}) {
      const entry = objects.get(key);
      if (options.onlyIf instanceof Headers) {
        assert.equal(options.onlyIf.get("if-none-match"), "*");
        if (entry) return null;
      } else if (options.onlyIf?.etagMatches && options.onlyIf.etagMatches !== entry?.etag)
        return null;
      const etag = `fixture-${++bucketSequence}`;
      objects.set(key, { body: String(body), etag });
      return { etag };
    },
  };
  const users = Object.fromEntries(
    [
      ["owner", "owner@journey.test"],
      ["instructor", "instructor@journey.test"],
      ["creator", "creator@journey.test"],
      ["learner", "same-email@journey.test"],
      ["other", "same-email@journey.test"],
    ].map(([role, email]) => [
      role,
      { id: `user_journey${role}`, email, accountUserId: `clerk:user_journey${role}` },
    ]),
  );
  const env = {
    BUCKET: bucket,
    DB: db,
    TNGO_CLERK_ENABLED: "true",
    TNGO_CLERK_OWNER_USER_ID: users.owner.id,
    CLERK_PUBLISHABLE_KEY: `pk_live_${Buffer.from("clerk.tngo.tv$").toString("base64")}`,
    CLERK_SECRET_KEY: "sk_live_syntheticjourneyonly",
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
    STRIPE_TEST_SECRET_KEY: "sk_test_synthetic_journey_only",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_synthetic_journey_only",
  };
  const clerkProvider = {
    createClerkClient: () => ({
      async authenticateRequest(request, options) {
        assert.equal(options.acceptsToken, "session_token");
        const role = /__session=([a-z]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
        const user = users[role];
        return {
          status: user ? "signed-in" : "signed-out",
          isAuthenticated: Boolean(user),
          headers: new Headers(),
          toAuth: () => ({
            userId: user?.id ?? null,
            sessionStatus: "active",
            sessionClaims: { iss: "https://clerk.tngo.tv", azp: origin },
          }),
        };
      },
      users: {
        async getUser(id) {
          const user = Object.values(users).find((user) => user.id === id);
          assert.ok(user, "Only declared provider fixture users exist");
          return {
            id,
            banned: false,
            locked: false,
            primaryEmailAddressId: `email_${id}`,
            firstName: "Fixture",
            lastName: id,
            emailAddresses: [
              { id: `email_${id}`, emailAddress: user.email, verification: { status: "verified" } },
            ],
          };
        },
      },
    }),
  };
  const cache = new Map();
  const load = (file) => {
    const filename = resolve(root, file);
    if (cache.has(filename)) return cache.get(filename).exports;
    const loadedModule = { exports: {} };
    cache.set(filename, loadedModule);
    const require = (specifier) => {
      if (specifier === "cloudflare:workers") return { env };
      if (specifier === "@clerk/backend") return clerkProvider;
      if (specifier === "server-only") return {};
      if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return nodeRequire(specifier);
      const base = specifier.startsWith("@/")
        ? resolve(root, specifier.slice(2))
        : resolve(dirname(filename), specifier);
      if (base === resolve(root, "db") || base === resolve(root, "db/index"))
        return { getD1: () => db };
      const target = [
        base,
        `${base}.ts`,
        `${base}.js`,
        resolve(base, "index.ts"),
        resolve(base, "index.js"),
      ].find((candidate) => /\.(?:ts|js)$/.test(candidate) && existsSync(candidate));
      assert.ok(target, `Missing actual dependency ${specifier} from ${file}`);
      assert.ok(target.startsWith(root), "Fixture imports stay within this checkout");
      return load(target);
    };
    const code = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        allowJs: true,
      },
    }).outputText;
    new Function("require", "module", "exports", `${code}\n//# sourceURL=${filename}`)(
      fixtureRequire(require, filename),
      loadedModule,
      loadedModule.exports,
    );
    return loadedModule.exports;
  };
  const authentication = load("lib/server/clerk-customer.ts");
  const context = load("lib/server/customer-context.ts");
  const providerObjects = new Map();
  let lastSession,
    sessionCount = 0;
  const stripe = load("lib/server/stripe-academy.ts");
  stripe.retrieveStripeTestObject = async (path) => {
    if (path === "/v1/account") return { id: "acct_syntheticjourney" };
    assert.ok(providerObjects.has(path), `Unexpected Stripe fixture object ${path}`);
    return structuredClone(providerObjects.get(path));
  };
  stripe.createStripeTestCheckoutSession = async (input) => {
    lastSession = {
      id: `cs_test_journey${++sessionCount}12345678`,
      object: "checkout.session",
      livemode: false,
      mode: "payment",
      status: "open",
      payment_status: "unpaid",
      payment_intent: null,
      url: `https://checkout.stripe.com/c/pay/journey${sessionCount}`,
      client_reference_id: input.orderId,
      amount_total: input.priceMinor,
      currency: "usd",
      metadata: {
        academy_order_id: input.orderId,
        academy_course_id: input.courseId,
        academy_account_user_id: input.accountUserId,
      },
    };
    providerObjects.set(`/v1/checkout/sessions/${lastSession.id}`, lastSession);
    return structuredClone(lastSession);
  };
  const call = async (
    role,
    file,
    method = "GET",
    input,
    params = {},
    key = crypto.randomUUID(),
    headers = {},
  ) => {
    const path = `/${file
      .replace(/^app\//, "")
      .replace(/\/route\.ts$/, "")
      .replace(/\[([^\]]+)\]/g, (_, key) => encodeURIComponent(params[key]))}`;
    const request = new Request(origin + path, {
      method,
      headers: {
        origin,
        "content-type": "application/json",
        "idempotency-key": key,
        ...(role ? { cookie: `__session=${role}` } : {}),
        ...headers,
      },
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
    });
    const route = load(file);
    let failure;
    const response = await authentication.handleCustomerAuthentication(request, env, async () => {
      try {
        return await route[method](request, { params: Promise.resolve(params) });
      } catch (error) {
        failure = error;
        throw error;
      }
    });
    if (failure) throw failure;
    assert.equal(
      context.getCustomerContext(),
      undefined,
      "Request account context cannot leak after a handler",
    );
    return response;
  };
  const notify = async (id, type, object, valid = true) => {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      id,
      object: "event",
      type,
      livemode: false,
      created: timestamp,
      data: { object },
    });
    const signature = createHmac("sha256", env.STRIPE_TEST_WEBHOOK_SECRET)
      .update(`${timestamp}.${body}`)
      .digest("hex");
    return load("app/api/webhooks/stripe-academy/route.ts").POST(
      new Request(`${origin}/api/webhooks/stripe-academy`, {
        method: "POST",
        body,
        headers: { "stripe-signature": `t=${timestamp},v1=${valid ? signature : "0".repeat(64)}` },
      }),
    );
  };
  insert(raw, "organizations", {
    id: "org_tngo",
    slug: "tngo",
    name: "Synthetic TNGo",
    kind: "platform",
  });
  insert(raw, "organization_memberships", {
    id: "journey_owner",
    organization_id: "org_tngo",
    user_email: users.owner.email,
    role: "owner",
    status: "active",
  });
  for (const [id, slug, type] of [
    ["journey_academy", "academy", "platform"],
    ["journey_subject", "skills-and-training", "platform"],
    ["journey_instructor", "journey-instructor", "instructor"],
    ["journey_creator", "journey-creator", "creator"],
  ]) {
    insert(raw, "channels", {
      id,
      organization_id: "org_tngo",
      slug,
      name: `Fixture ${type}`,
      channel_type: type,
      verification_status: "verified",
      publishing_status: "active",
    });
    if (type !== "platform")
      insert(raw, "channel_studio_workspaces", {
        channel_id: id,
        organization_id: "org_tngo",
        status: "active",
        template_key: "standard_channel_v1",
        template_version: 1,
        terms_version: "channel_media_terms_v1",
        created_by: users.owner.email,
        updated_by: users.owner.email,
      });
  }
  insert(raw, "channel_hierarchy", {
    id: "journey_subject_hierarchy",
    organization_id: "org_tngo",
    parent_channel_id: "journey_academy",
    child_channel_id: "journey_subject",
  });
  insert(raw, "academy_instructor_profiles", {
    channel_id: "journey_instructor",
    organization_id: "org_tngo",
    display_name: "Journey Instructor",
    created_by: users.owner.email,
    updated_by: users.owner.email,
  });
  raw
    .prepare(
      "UPDATE academy_instructor_profiles SET verification_status='verified',verification_evidence_json='{}',verification_evidence_sha256=?,verified_by=?,verified_at=CURRENT_TIMESTAMP,status='active',updated_by=?,version=2 WHERE channel_id='journey_instructor'",
    )
    .run("1".repeat(64), users.owner.email, users.owner.email);
  for (const role of ["instructor", "creator"]) {
    const user = users[role],
      channel = `journey_${role}`;
    const workspaceRole = role === "instructor" ? "brand_admin" : "brand_editor";
    insert(raw, "channel_invitations", {
      id: `journey_invite_${role}`,
      organization_id: "org_tngo",
      channel_id: channel,
      invited_email: user.email,
      role: workspaceRole,
      token_sha256: role.padEnd(64, "a"),
      status: "accepted",
      accepted_by: user.email,
      accepted_at: "2026-10-07T00:00:00Z",
    });
    insert(raw, "channel_memberships", {
      id: `journey_member_${role}`,
      organization_id: "org_tngo",
      channel_id: channel,
      user_email: user.email,
      account_user_id: user.accountUserId,
      role: workspaceRole,
      status: "active",
      invitation_id: `journey_invite_${role}`,
      activated_by: users.owner.email,
      activated_at: "2026-10-07T00:00:00Z",
    });
  }
  return {
    raw,
    db,
    load,
    call,
    users,
    env,
    bucket,
    objects,
    network,
    context,
    authentication,
    providerObjects,
    notify,
    get session() {
      return lastSession;
    },
    get sessionCount() {
      return sessionCount;
    },
  };
}
