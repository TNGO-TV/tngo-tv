import { asCustomer } from "./helpers/customer-context.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

const founding = ["pof-usa", "hardy-rifles", "archon-firearms", "grayboe-rifle-stocks"];

test("every founding brand has Zin.Zan from the migration; other channels start without it", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const rows = f.raw.prepare("SELECT slug, channel_type, zinzan_enabled FROM channels").all();
  for (const row of rows)
    assert.equal(
      row.zinzan_enabled,
      founding.includes(row.slug) && row.channel_type === "manufacturer" ? 1 : 0,
      row.slug,
    );
  assert.ok(rows.some((row) => row.slug === "pof-usa"));
  assert.throws(() => f.raw.exec("UPDATE channels SET zinzan_enabled=2 WHERE slug='pof-usa'"));
});

test("only TNGO's owner switches Zin.Zan, for brands only, with an audit record", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const auth = await load("lib/server/brand-studio.ts", {
    ...f.deps,
    getCustomerContext: () => null,
    ownerIdentityAllowed: (actor) => actor === "owner@fixture.test",
  });
  const route = await f.route("app/api/brand-studio/channels/[slug]/zinzan/route.ts", auth);
  const patch = (email, body, slug = "pof-usa", origin = "https://fixture.test") =>
    asCustomer(
      email,
      email === "owner@fixture.test" ? "clerk:fixture-owner" : "clerk:fixture-visitor",
      () =>
        route.PATCH(
          new Request("https://fixture.test/api/zinzan", {
            method: "PATCH",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
          { params: Promise.resolve({ slug }) },
        ),
      email === "owner@fixture.test",
    );
  const state = () =>
    f.raw.prepare("SELECT zinzan_enabled FROM channels WHERE slug='pof-usa'").get().zinzan_enabled;
  assert.equal((await patch("visitor@fixture.test", { enabled: false })).status, 403);
  assert.equal(
    (await patch("owner@fixture.test", { enabled: false }, "pof-usa", "https://attacker.test"))
      .status,
    403,
  );
  assert.equal((await patch("owner@fixture.test", { enabled: "no" })).status, 400);
  assert.equal(state(), 1);
  const off = await patch("owner@fixture.test", { enabled: false });
  assert.equal(off.status, 200, await off.text());
  assert.equal(state(), 0);
  assert.equal((await patch("owner@fixture.test", { enabled: true })).status, 200);
  assert.equal(state(), 1);
  const audits = f.raw
    .prepare(
      "SELECT COUNT(*) AS n FROM channel_audit_events WHERE action='channel.zinzan_access_changed'",
    )
    .get();
  assert.equal(audits.n, 2);
  const other = f.raw
    .prepare(
      "SELECT c.slug FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.status='active' WHERE c.channel_type<>'manufacturer' LIMIT 1",
    )
    .get();
  if (other)
    assert.equal((await patch("owner@fixture.test", { enabled: true }, other.slug)).status, 400);
});
