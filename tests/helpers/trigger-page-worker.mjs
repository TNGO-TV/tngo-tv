import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { triggerWorker } from "./trigger-worker.mjs";

// Synthetic identities only. Contact fields describe historical fixture rows;
// authentication uses an isolated issuer subject, never an email lookup.
export function checkerIdentity(page) {
  if (page.signedOut) return null;
  if (page.identity) return page.identity;
  if (/^\/studio(?:\/|$)/.test(page.route))
    return { id: "fixture_owner", email: "owner@tngo.test" };
  if (/^\/(?:course|channel|creator|business)-studio(?:\/|$)/.test(page.route))
    return { id: "fixture_instructor", email: "instructor@tngo.test" };
  if (/^\/(?:account|social)(?:\/|$)/.test(page.route) || page.route === "/academy/library")
    return { id: "fixture_social", email: "social@tngo.test" };
  return null;
}
export function checkerSubject(identity) {
  assert.match(identity.id, /^fixture[_-][a-z_]+$/);
  return "user_" + identity.id.replace(/[^a-z]/g, "");
}
export function checkerAccountId(identity) {
  return "trigger:" + checkerSubject(identity);
}

/** Real built Worker, native auth-state DO and migrated D1. No window SDK,
 * forged acceptance cookie or live network. Browser launch MUST use browserOptions.
 * API tests use request(context), dispatching to the same native Worker directly.
 */
export async function startCheckerWorker(root, pages, setup = {}, options = {}) {
  assert.equal(resolve(root), process.cwd());
  const cleanup = [],
    identities = pages.map(checkerIdentity).filter(Boolean);
  const t = { after: (fn) => cleanup.push(fn) };
  async function close() {
    for (const fn of cleanup.reverse()) await fn();
    cleanup.length = 0;
  }
  assert.ok(!options.localDeletion, "No undocumented issuer deletion fixture");
  const playback =
    pages.some((page) => page.fixture === "tests/fixtures/pages/zinzan-film.sql") ||
    options.localMux;
  try {
    const fixture = await triggerWorker(t, identities.map(checkerSubject), {
      bindings: {
        TRIGGER_OWNER_SUBJECTS: "user_fixtureowner",
        ...(playback
          ? {
              MUX_SIGNING_KEY_ID: "CheckerSigning01",
              MUX_SIGNING_PRIVATE_KEY: generateKeyPairSync("rsa", { modulusLength: 2048 })
                .privateKey.export({ type: "pkcs8", format: "der" })
                .toString("base64"),
            }
          : {}),
        ...options.localStripe?.bindings,
        ...options.localMux?.bindings,
        ...options.bindings,
      },
      resourceTmpPath: options.mailDirectory,
      crossBrowser: options.crossBrowser,
      env: {
        ...(options.mailDirectory
          ? {
              IMAGES: { type: "images" },
              EMAIL: {
                type: "send-email",
                allowedDestinationAddresses: options.freshInvitees.map((user) => user.email),
              },
            }
          : {}),
        ...options.env,
      },
      exports: options.exports,
      outbound: async (request) => {
        const origin = new URL(request.url).origin;
        if (options.localStripe && origin === "https://api.stripe.com")
          return options.localStripe.respond(request);
        if (options.localMux && origin === "https://api.mux.com")
          return options.localMux.respond(request, (url) => fixture.runtime.dispatchFetch(url));
        if (options.outbound) return options.outbound(request);
        throw Error("Unexpected isolated provider request");
      },
      seedDatabase: async (db) => {
        for (const file of new Set(
          pages
            .flatMap(
              (page) =>
                page.fixture ??
                (/^\/(channel|course|business|creator)-studio/.test(page.route)
                  ? "tests/fixtures/pages/course-studio.sql"
                  : null),
            )
            .filter(Boolean),
        )) {
          assert.match(
            file,
            /^tests\/(?:fixtures\/pages\/[\w-]+|browser\/dashboard-hardening-fixture)\.sql$/,
          );
          // Convert only these known synthetic account IDs. Applied migrations
          // and historical production identity mappings remain untouched.
          const sql = (await readFile(resolve(root, file), "utf8")).replaceAll(
            "clerk:user_fixture",
            "trigger:user_fixture",
          );
          db.exec(sql);
        }
        const fresh = new Set((options.freshInvitees ?? []).map(checkerAccountId));
        for (const identity of new Map(identities.map((i) => [checkerAccountId(i), i])).values()) {
          const account = checkerAccountId(identity);
          if (fresh.has(account)) continue;
          db.prepare(
            "INSERT INTO memberships(account_user_id,status,current_period_end,cancel_at_period_end,stripe_customer_id,stripe_subscription_id,stripe_event_created,version) VALUES (?,'active','2099-01-01',0,?,?,0,1)",
          ).run(account, "customer-" + account, "sub-" + account);
          db.prepare(
            "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES (?,'Checker member',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
          ).run(account);
          db.prepare(
            "INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at) VALUES (?,'approved',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'fixture-reviewer','assisted_identity_review','fixture','2099-01-01')",
          ).run(account);
        }
        if (identities.some((i) => i.id === "fixture_owner")) {
          assert.ok(
            db
              .prepare("PRAGMA table_info(organization_memberships)")
              .all()
              .some((c) => c.name === "account_user_id"),
            "PR #537 prerequisite: organization_memberships.account_user_id is missing; never authorize by fixture email",
          );
          db.prepare(
            "INSERT OR IGNORE INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status) VALUES ('fixture_owner','org_tngo','owner@tngo.test','trigger:user_fixtureowner','owner','active')",
          ).run();
        }
        if (options.seedDatabase) await options.seedDatabase(db);
        assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
      },
    });
    setup.authentication = "native-trigger-oidc-pkce";
    return {
      ...fixture,
      close,
      localDatabase: await fixture.runtime.getD1Database("DB"),
      localMedia: await fixture.runtime.getR2Bucket("BUCKET"),
      hasIdentity: (page) => Boolean(checkerIdentity(page)),
      configure: (context, page) =>
        fixture.configure(
          context,
          checkerIdentity(page) ? checkerSubject(checkerIdentity(page)) : null,
        ),
      request: (context) =>
        Object.fromEntries(
          ["get", "post", "head", "delete", "put", "patch"].map((method) => [
            method,
            (url, init = {}) =>
              fixture.api(context, url, { ...init, method: method.toUpperCase() }),
          ]),
        ),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
