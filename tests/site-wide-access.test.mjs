import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import { NOT_FOUND_PAGE, isDocumentRequest } from "./support/page-recovery-module.mjs";
import { embedClient, EMBED_REFUSAL_MESSAGE } from "../lib/server/embed-client.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { getCustomerContext, withCustomerContext } from "../lib/server/customer-context.ts";
import { load } from "./helpers/studios-fixture.mjs";

const { ROUTE_ACCESS } = await loadD1Module("lib/domain/access.ts", { PAYWALL_ENFORCED: true });
const origin = "https://tngo.tv";
const allows = {
  anonymous: ["visitor", "studio", "machine"],
  visitor: ["visitor", "studio", "machine", "signed_in"],
  member_unverified: ["visitor", "studio", "machine", "signed_in", "member_unverified"],
  member: ["visitor", "studio", "machine", "signed_in", "member_unverified", "member"],
};
const examples = Object.keys(ROUTE_ACCESS).map((pattern) =>
  pattern.replace(/\[\[?\.\.\.[^\]]+\]\]?/g, "fixture/detail").replace(/\[[^\]]+\]/g, "fixture"),
);
examples.push(
  "/api/social/moderation",
  "/api/social/comments",
  "/api/social/profiles/person/follow",
  "/social",
  "/unknown-route",
  "/api/unknown-route",
  "/watch.rsc?tab=films&_rsc=key",
  "/activate?code=ABC",
);

for (const enforced of [false, true]) {
  test(`authenticated Worker dispatch for every route rule with paywall ${enforced ? "on" : "off"}`, async () => {
    const { routeAccess } = await loadD1Module("lib/domain/access.ts", {
      PAYWALL_ENFORCED: enforced,
    });
    // One table whatever the flag says.
    assert.equal(routeAccess("/__clerk/v1/client"), undefined);
    assert.equal(routeAccess("/_vinext/image"), "visitor");
    let identity,
      reads = 0,
      checks = 0;
    const gate = await load("worker/access-gate.ts", {
      getCustomerContext,
      getAccess: async () => {
        reads++;
        assert.ok(getCustomerContext()?.user);
        return { level: identity };
      },
    });
    const handled = () => new Response(null, { status: 204 });
    const { default: worker } = await load("worker/index.ts", {
      ...(await load("lib/server/edge-signals.ts")),
      PAYWALL_ENFORCED: enforced,
      embedClient,
      EMBED_REFUSAL_MESSAGE,
      routeAccess: (...args) => {
        assert.ok(
          enforced && getCustomerContext(),
          "uncached requests classify inside authentication",
        );
        return routeAccess(...args);
      },
      isPublicPageRequest: () => false,
      publicDataRequest: () => false,
      anonymousPageRequest: () => true,
      triggersNewsSync: () => false,
      isIndexableNewsPath: () => false,
      applySecurityHeaders: () => {},
      withPageRecovery: (_request, next) => next(),
      NOT_FOUND_PAGE,
      isDocumentRequest,
      handleCustomerAuthentication: (_request, _env, next) =>
        withCustomerContext(
          {
            user: identity === "anonymous" ? null : { accountUserId: "account" },
            clerkSessionPresent: identity !== "anonymous",
          },
          next,
        ),
      enforceRouteAccess: (...args) => {
        checks++;
        assert.ok(getCustomerContext(), "gate must be inside the authenticated callback");
        return gate.enforceRouteAccess(...args);
      },
      ownerBackup: () => null,
      handler: { fetch: handled },
    });
    for (identity of Object.keys(allows)) {
      for (const example of examples) {
        // The slash variant exercises the same policy without invoking the image optimizer fixture.
        const path = example === "/_vinext/image" ? example + "/" : example;
        for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
          const req = new Request(origin + path, { method });
          const url = new URL(req.url);
          const rule = routeAccess(url.pathname, method);
          const readBefore = reads,
            checksBefore = checks;
          const res = await worker.fetch(req, {}, {});
          const label = [identity, method, path].join(" ");
          if (path.startsWith("/embed/")) {
            assert.equal(res.status, 403, label);
            assert.equal(reads, readBefore, label);
            assert.equal(checks, checksBefore, label);
            continue;
          }
          assert.equal(checks - checksBefore, Number(enforced), label);
          assert.equal(
            reads - readBefore,
            Number(
              enforced &&
                identity !== "anonymous" &&
                ["member_unverified", "member"].includes(rule),
            ),
            label,
          );
          if (!enforced || allows[identity].includes(rule)) {
            assert.equal(res.status, 204, label);
            continue;
          }
          assert.match(res.headers.get("cache-control"), /no-store/, label);
          if (!rule) {
            assert.equal(res.status, 404, label);
            if (path.startsWith("/api/")) {
              assert.deepEqual(await res.json(), { error: "NOT_FOUND" }, label);
            } else {
              assert.match(res.headers.get("content-type"), /^text\/plain/, label);
              assert.equal(await res.text(), "Not Found", label);
            }
          } else if (path.startsWith("/api/") || path === "/sign-up/checkout") {
            assert.equal(res.status, identity === "anonymous" ? 401 : 403, label);
            const reason = {
              anonymous: "AUTHENTICATION_REQUIRED",
              visitor: "MEMBERSHIP_REQUIRED",
              member_unverified: "VERIFICATION_REQUIRED",
            }[identity];
            assert.deepEqual(await res.json(), { error: reason }, label);
          } else {
            assert.equal(res.status, ["GET", "HEAD"].includes(method) ? 307 : 303, label);
            const join = new URL(res.headers.get("location"));
            assert.equal(join.origin + join.pathname, origin + "/sign-up", label);
            assert.equal(
              join.searchParams.get("return_to"),
              path === "/watch.rsc?tab=films&_rsc=key" ? "/watch?tab=films" : path,
              label,
            );
          }
        }
      }
    }
  });
}
test("membership read failures close access without disclosing the database error", async () => {
  const { enforceRouteAccess } = await load("worker/access-gate.ts", {
    getCustomerContext: () => ({ user: { accountUserId: "account" } }),
    getAccess: async () => {
      throw new Error("database failure");
    },
  });
  const response = await enforceRouteAccess(
    new Request(origin + "/api/account/brands/a/follow"),
    "member",
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "ACCESS_UNAVAILABLE" });
});

test("an expired checkout returns the authentication response to the checkout button", async () => {
  const { enforceRouteAccess } = await load("worker/access-gate.ts", {
    getCustomerContext: () => ({ user: null }),
  });
  const destination = "/watch?tab=films";
  const response = await enforceRouteAccess(
    new Request(origin + "/sign-up/checkout?" + new URLSearchParams({ return_to: destination }), {
      method: "POST",
      headers: { accept: "text/html" },
    }),
    "signed_in",
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "AUTHENTICATION_REQUIRED" });
  assert.equal(response.headers.get("refresh"), null);
});
