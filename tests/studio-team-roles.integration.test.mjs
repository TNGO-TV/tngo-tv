import test from "node:test";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { studiosFixture, load, insert } from "./helpers/studios-fixture.mjs";

async function fixture(t) {
  const f = await studiosFixture();
  t.after(f.close);
  const context = await load("lib/server/customer-context.ts", { AsyncLocalStorage });
  const request = await load("lib/server/request.ts", {
    getD1: f.deps.getD1,
    sha256Hex: f.deps.sha256Hex,
    ...context,
  });
  const deps = { getD1: f.deps.getD1, sha256Hex: f.deps.sha256Hex, ...context, ...request };
  const brand = await load("lib/server/brand-studio.ts", deps);
  const owner = await load("lib/server/studio.ts", deps);
  const channel = f.raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get();
  for (const [index, role] of ["brand_viewer", "brand_editor", "brand_admin"].entries()) {
    const email = role + "@fixture.test";
    insert(f.raw, "channel_invitations", {
      id: "invite_" + role,
      organization_id: "org_tngo",
      channel_id: channel.id,
      invited_email: email,
      role,
      token_sha256: String(index + 1).repeat(64),
      status: "accepted",
      accepted_by: email,
      accepted_at: "2026-09-14T00:00:00Z",
    });
    insert(f.raw, "channel_memberships", {
      id: "member_" + role,
      organization_id: "org_tngo",
      channel_id: channel.id,
      user_email: email,
      account_user_id: "clerk:" + role,
      role,
      status: "active",
      invitation_id: "invite_" + role,
      activated_by: email,
      activated_at: "2026-09-14T00:00:00Z",
    });
  }
  f.raw
    .prepare("UPDATE organization_memberships SET account_user_id=? WHERE id=?")
    .run("clerk:owner", "studio-fixture-owner");
  // studiosFixture already seeds the exact active owner; reuse it for the real context guards.
  assert.equal(
    f.raw.prepare("SELECT role FROM organization_memberships WHERE id='studio-fixture-owner'").get()
      .role,
    "owner",
  );
  const run = (role, fn, extra = {}) =>
    context.withCustomerContext(
      {
        user: role
          ? { email: role + "@fixture.test", accountUserId: "clerk:" + role, provider: "clerk" }
          : null,
        clerkSessionPresent: Boolean(role),
        canUseOwnerMembership: role === "owner",
        ...extra,
      },
      fn,
    );
  return { ...f, brand, owner, run };
}
const request = () =>
  new Request("https://fixture.test/api", {
    headers: {
      origin: "https://fixture.test",
      "oai-authenticated-user-email": "owner@fixture.test",
      "oai-authenticated-user-id": "clerk:owner",
    },
  });

test("actual verified-context guards separate owner Operations from three scoped channel roles", async (t) => {
  const f = await fixture(t);
  for (const role of ["brand_viewer", "brand_editor", "brand_admin"])
    await f.run(role, async () => {
      assert.equal((await f.owner.requireStudioOwner(request())).response.status, 403);
      const access = await f.brand.requireBrandStudio(request());
      assert.equal(access.principal.isOwner, false);
      assert.deepEqual(
        access.principal.channels.map((c) => c.slug),
        ["pof-usa"],
      );
      assert.equal(
        (await f.brand.requireBrandChannel(request(), "hardy-rifles")).response.status,
        403,
      );
      assert.equal((await f.brand.requireBrandChannel(request(), "pof-usa")).response, null);
      const edit = await f.brand.requireBrandChannel(request(), "pof-usa", "brand_editor");
      assert.equal(edit.response?.status ?? 200, role === "brand_viewer" ? 403 : 200);
      const admin = await f.brand.requireBrandChannel(request(), "pof-usa", "brand_admin");
      assert.equal(admin.response?.status ?? 200, role === "brand_admin" ? 200 : 403);
      assert.equal(
        (await f.brand.requireBrandChannel(request(), "pof-usa", "owner")).response.status,
        403,
      );
    });
  await f.run("owner", async () => {
    assert.equal((await f.owner.requireStudioOwner(request())).response, null);
    assert.equal(
      (await f.brand.requireBrandChannel(request(), "hardy-rifles", "owner")).response,
      null,
    );
  });
});

test("sign-in alone, spoofed identity headers, replaced identity and suspended membership never grant Studio access", async (t) => {
  const f = await fixture(t);
  await f.run(null, async () => {
    assert.equal((await f.owner.requireStudioOwner(request())).response.status, 401);
    assert.equal((await f.brand.requireBrandStudio(request())).response.status, 401);
  });
  await f.run("unassigned", async () => {
    assert.equal((await f.brand.requireBrandStudio(request())).response.status, 403);
    assert.equal((await f.owner.requireStudioOwner(request())).response.status, 403);
  });
  await f.run(
    "brand_editor",
    async () => {
      assert.equal((await f.brand.requireBrandStudio(request())).response.status, 403);
    },
    {
      user: {
        email: "brand_editor@fixture.test",
        accountUserId: "clerk:replacement",
        provider: "clerk",
      },
    },
  );
  f.raw.exec(
    "UPDATE channel_memberships SET status='suspended',suspended_by='owner@fixture.test',suspended_at='2026-09-14T00:00:00Z',version=version+1 WHERE id='member_brand_editor'",
  );
  await f.run("brand_editor", async () =>
    assert.equal((await f.brand.requireBrandStudio(request())).response.status, 403),
  );
  await f.run(
    "owner",
    async () => assert.equal((await f.owner.requireStudioOwner(request())).response.status, 403),
    { canUseOwnerMembership: false },
  );
});
