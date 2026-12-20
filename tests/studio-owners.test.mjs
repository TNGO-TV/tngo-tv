import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";
import { asCustomer, getCustomerContext } from "./helpers/customer-context.mjs";
import { ownerIdentityAllowed } from "../lib/server/customer-context.ts";

test("only configured active owners can list, grant and revoke owner rows, with atomic audit and last-owner protection", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  const requests = await load("lib/server/request.ts", { getCustomerContext });
  const { requireStudioOwner } = await load("lib/server/studio.ts", {
    ...requests,
    ownerIdentityAllowed,
    getD1: () => f.db,
  });
  const customer = await load("lib/server/clerk-customer.ts");
  f.raw
    .prepare("UPDATE organization_memberships SET account_user_id=? WHERE id=?")
    .run("clerk:user_1", "studio-fixture-owner");
  const owner = f.auth.actor,
    second = "second@example.test",
    unlisted = "third@example.test";
  const members = [owner, second, unlisted].map((email, i) => ({
    id: "user_" + (i + 1),
    primaryEmailAddressId: "primary",
    emailAddresses: [{ id: "primary", emailAddress: email, verification: { status: "verified" } }],
  }));
  const env = { TNGO_CLERK_OWNER_USER_ID: "user_1,user_2" };
  const route = await load("app/api/studio/owners/route.ts", {
    ...requests,
    ...customer,
    ...(await load("lib/server/crypto.ts")),
    ...(await load("lib/server/brand-studio.ts")),
    env,
    getD1: () => f.db,
    requireStudioOwner,
    clerkConfiguration: () => ({ enabled: true }),
    createClerkClient: () => ({
      users: {
        getUser: async (id) => members.find((user) => user.id === id),
        getUserList: async ({ userId, emailAddress }) => ({
          data: members.filter(
            (user) =>
              userId?.includes(user.id) ||
              emailAddress?.includes(user.emailAddresses[0].emailAddress),
          ),
        }),
      },
    }),
  });
  function call(method, actor, payload, origin = "https://tngo.tv") {
    const subject = members.find((user) => user.emailAddresses[0].emailAddress === actor)?.id;
    return asCustomer(
      actor,
      "clerk:" + subject,
      () =>
        route[method](
          new Request("https://tngo.tv/api/studio/owners", {
            method,
            headers: { origin, "content-type": "application/json" },
            body:
              method === "GET"
                ? undefined
                : JSON.stringify({
                    accountUserId:
                      "clerk:" +
                      (members.find((user) => user.emailAddresses[0].emailAddress === payload)
                        ?.id ?? "user_missing"),
                  }),
          }),
        ),
      customer.configuredOwnerSubjects(env.TNGO_CLERK_OWNER_USER_ID).has(subject),
    );
  }
  const audit = () =>
    f.raw
      .prepare(
        "SELECT action,entity_id,actor_email,payload_json FROM audit_events WHERE action LIKE 'owner.%' ORDER BY rowid",
      )
      .all();
  for (const method of ["GET", "POST", "DELETE"]) {
    assert.equal((await call(method, second, unlisted)).status, 403);
    assert.equal((await call(method, owner, second, "https://invalid.example")).status, 403);
  }
  assert.equal((await (await call("DELETE", owner, owner)).json()).error, "LAST_OWNER");
  assert.equal((await call("POST", owner, "missing@example.test")).status, 404);
  assert.equal((await call("POST", owner, second)).status, 200);
  assert.equal((await call("POST", owner, second)).status, 200);
  assert.equal((await call("POST", owner, unlisted)).status, 200);
  assert.equal((await call("GET", unlisted)).status, 403);
  const list = await call("GET", second);
  assert.equal(list.status, 200);
  assert.match(list.headers.get("cache-control"), /no-store/);
  assert.deepEqual((await list.json()).owners, [
    { accountUserId: "clerk:user_1", status: "active", configured: true },
    { accountUserId: "clerk:user_2", status: "active", configured: true },
    { accountUserId: "clerk:user_3", status: "active", configured: false },
  ]);
  assert.equal((await (await call("DELETE", owner, owner)).json()).error, "OWNER_SELF_REVOKE");
  f.raw.exec(
    "CREATE TRIGGER fail_owner_audit BEFORE INSERT ON audit_events WHEN NEW.action='owner.revoked' BEGIN SELECT RAISE(ABORT,'fixture'); END;",
  );
  assert.equal((await call("DELETE", owner, second)).status, 503);
  assert.equal((await call("GET", second)).status, 200);
  f.raw.exec("DROP TRIGGER fail_owner_audit");
  assert.equal((await call("DELETE", owner, second)).status, 200);
  assert.equal((await call("DELETE", owner, second)).status, 200);
  assert.equal((await call("GET", second)).status, 403);
  assert.equal(
    (await (await call("GET", owner)).json()).owners.find(
      (row) => row.accountUserId === "clerk:user_2",
    ).status,
    "revoked",
  );
  assert.deepEqual(
    audit().map((row) => row.action),
    ["owner.granted", "owner.granted", "owner.revoked"],
  );
  assert.equal(audit()[0].entity_id, audit()[2].entity_id);
  assert.ok(audit().every((row) => row.actor_email !== owner && row.payload_json === "{}"));
  assert.equal((await call("POST", owner, second)).status, 200);
  const concurrent = await Promise.all([
    call("DELETE", owner, second),
    call("DELETE", second, owner),
  ]);
  assert.deepEqual(concurrent.map((response) => response.status).sort(), [200, 403]);
  assert.equal(audit().length, 5);
});
