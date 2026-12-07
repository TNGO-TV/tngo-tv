import assert from "node:assert/strict";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
test("media management is channel scoped, versioned and never publishes an edit", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw
    .prepare("SELECT id,slug,channel_type AS channelType FROM channels WHERE slug='pof-usa'")
    .get();
  const other = f.raw.prepare("SELECT id,slug FROM channels WHERE slug<>'pof-usa' LIMIT 1").get();
  function media(id, target = channel) {
    insert(f.raw, "official_channel_media", {
      id,
      organization_id: "org_tngo",
      channel_id: target.id,
      title: id,
      media_kind: "video",
      orientation: "landscape",
      source_provider: "google_drive",
      source_file_id: id,
      inclusion_status: "included_private",
      release_status: "draft_only",
      automatic_publish: 0,
      automatic_syndication: 0,
    });
  }
  media("manage_film_a");
  media("manage_film_b");
  media("foreign_film", other);
  let role = "brand_admin";
  const route = await f.route("app/api/brand-studio/channels/[slug]/media-management/route.ts", {
    ...(await load("lib/server/brand-studio.ts", f.deps)),
    ...(await load("lib/server/film-views.ts", {
      ...f.deps,
      ...(await load("lib/domain/free-viewing.ts")),
    })),
    requireBrandChannel: async (_request, _slug, minimum) =>
      role === "brand_viewer" && minimum
        ? { response: new Response(null, { status: 403 }) }
        : { channel, principal: { actor: "owner@fixture.test", organizationId: "org_tngo" } },
  });
  const context = { params: Promise.resolve({ slug: channel.slug }) };
  const send = (body) =>
    route.PATCH(
      new Request("https://fixture.test/manage", {
        method: "PATCH",
        headers: { origin: "https://fixture.test", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      context,
    );
  const list = async () =>
    (await (await route.GET(new Request("https://fixture.test/manage"), context)).json()).items;
  role = "brand_viewer";
  assert.equal(
    (
      await send({
        action: "save",
        id: "manage_film_a",
        version: 1,
        title: "New title",
        label: "Label",
      })
    ).status,
    403,
  );
  role = "brand_admin";
  assert.equal(
    (await send({ action: "save", id: "foreign_film", version: 1, title: "No access", label: "" }))
      .status,
    409,
  );
  assert.equal(
    (
      await send({
        action: "save",
        id: "manage_film_a",
        version: 1,
        title: "New title",
        label: "One line",
      })
    ).status,
    200,
  );
  assert.equal(
    (await send({ action: "save", id: "manage_film_a", version: 1, title: "Stale", label: "" }))
      .status,
    409,
  );
  assert.equal(
    f.raw
      .prepare("SELECT release_status FROM official_channel_media WHERE id='manage_film_a'")
      .get().release_status,
    "draft_only",
  );
  assert.equal(
    (await send({ action: "feature", id: "manage_film_a", version: 2 })).status,
    409,
    "private media cannot be selected for Play",
  );
  const ids = (await list())
    .filter((item) => item.kind === "film")
    .map((item) => item.id)
    .reverse();
  assert.equal(
    (await send({ action: "reorder", kind: "film", ids: [...ids, "foreign_film"] })).status,
    409,
  );
  assert.equal((await send({ action: "reorder", kind: "film", ids })).status, 200);
  assert.deepEqual(
    (await list()).filter((item) => item.kind === "film").map((item) => item.id),
    ids,
  );
  const current = (await list()).find((item) => item.id === "manage_film_a");
  assert.equal(current.title, "New title");
  assert.equal(current.label, "One line");
  // Members and free viewers are two lines; another channel's views never leak in.
  const kind = { manufacturer: "official", creator: "creator", business: "business" }[
    channel.channelType
  ];
  const views = f.raw.prepare(
    "INSERT INTO film_view_totals(media_key,day,audience,kind,views) VALUES(?,?,?,?,?)",
  );
  views.run(`${kind}:manage_film_a`, "2026-12-06", "member", "full", 3);
  views.run(`${kind}:manage_film_a`, "2026-12-07", "member", "preview", 1);
  views.run(`${kind}:manage_film_a`, "2026-12-07", "free", "full", 5);
  views.run(`${kind}:foreign_film`, "2026-12-07", "member", "full", 9);
  const counted = (await list()).find((item) => item.id === "manage_film_a");
  assert.equal(counted.memberViews, 4);
  assert.equal(counted.freeViews, 5);
  const unseen = (await list()).find((item) => item.id === "manage_film_b");
  assert.deepEqual([unseen.memberViews, unseen.freeViews], [0, 0]);
  assert.equal(
    (await send({ action: "delete", id: current.id, version: current.version })).status,
    200,
  );
  assert.ok(!(await list()).some((item) => item.id === current.id));
  assert.equal(
    f.raw.prepare("SELECT inclusion_status FROM official_channel_media WHERE id=?").get(current.id)
      .inclusion_status,
    "excluded",
  );
  assert.equal(
    f.raw.prepare("SELECT title FROM official_channel_media WHERE id='foreign_film'").get().title,
    "foreign_film",
  );
});
