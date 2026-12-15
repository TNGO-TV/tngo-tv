import assert from "node:assert/strict";
import test from "node:test";
import { studiosFixture, load } from "./helpers/studios-fixture.mjs";
import { asCustomer } from "./helpers/customer-context.mjs";
import { ownerIdentityAllowed } from "../lib/server/customer-context.ts";
import { loadDirector } from "./helpers/director-loader.mjs";
const { studioSourceHref } = await loadDirector("lib/domain/news-source.ts");
const { createDirectorClient } = await loadDirector("lib/client/director-api.ts");
const { syntheticDirector } = await loadDirector("tests/fixtures/director-worker.ts");
const { directorDraftInput } = await loadDirector("lib/domain/director-newsroom.ts");

async function setup(t) {
  const f = await studiosFixture();
  t.after(f.close);
  const image = await load("lib/domain/news-image.ts");
  const news = await load("lib/domain/news.ts", image);
  const reads = await load("lib/server/news.ts", { ...news, getD1: () => f.db });
  const schedule = await load("lib/server/news-schedule.ts");
  const newsroom = await load("lib/server/newsroom.ts", {
    ...news,
    ...reads,
    ...schedule,
    studioSourceHref,
    ownerIdentityAllowed,
    getD1: () => f.db,
    launchManufacturerChannels: [],
  });
  const route = await load("app/api/studio/news/route.ts", {
    ...f.deps,
    ...news,
    ...newsroom,
    HERO_RULES: image.HERO_RULES,
    env: {},
  });
  const ownerDependencies = { ...f.deps };
  delete ownerDependencies.requireStudioOwner;
  const owner = await load("lib/server/studio.ts", { ...ownerDependencies, ownerIdentityAllowed });
  const env = {};
  const access = await load("app/api/studio/director/access/route.ts", { ...owner, env });
  return { ...f, route, newsroom, access, env };
}
const origin = "http://localhost:4179";
const ownerRun = (callback) =>
  asCustomer("owner@fixture.test", "clerk:fixture-owner", callback, true);

test("Director access uses the real Studio owner guard and is off unless explicitly enabled", async (t) => {
  const f = await setup(t);
  const req = new Request(`${origin}/api/studio/director/access`);
  assert.equal((await ownerRun(() => f.access.GET(req))).status, 200);
  assert.deepEqual(await (await ownerRun(() => f.access.GET(req))).json(), {
    enabled: false,
    fixtureControls: false,
    offlineReview: false,
  });
  f.env.TNGO_STUDIO_DIRECTOR_ENABLED = "true";
  assert.deepEqual(await (await ownerRun(() => f.access.GET(req))).json(), {
    enabled: true,
    fixtureControls: false,
    offlineReview: false,
  });
  for (const identity of [
    ["", "", false],
    ["viewer@fixture.test", "clerk:viewer", false],
    ["owner@fixture.test", "clerk:unbound-owner", false],
    ["brand@fixture.test", "clerk:brand", false],
  ]) {
    const response = await asCustomer(
      ...identity.slice(0, 2),
      () => f.access.GET(req),
      identity[2],
    );
    assert.ok([401, 403].includes(response.status));
  }
});

test("Director creates only a native source-linked Draft; retries never overwrite it or publish", async (t) => {
  const f = await setup(t);
  const calls = [];
  const fetcher = async (path, init = {}) => {
    const request = new Request(origin + path, { ...init, headers: { ...init.headers, origin } });
    calls.push({ path, method: request.method, type: request.headers.get("content-type") });
    return ownerRun(() => f.route[request.method](request));
  };
  const client = createDirectorClient(fetcher);
  const job = syntheticDirector().jobs[0];
  job.artifacts.forEach((a) => (a.status = "approved"));
  const receipt = await client.newsroomDraft(job);
  const article = await f.newsroom.studioArticle(receipt.id);
  assert.equal(article.state, "Draft");
  assert.equal(article.source, "studio");
  const links = JSON.parse(article.bodyJson)
    .flatMap((block) => block.spans ?? [])
    .filter((span) => span.href);
  assert.deepEqual(links, [
    { t: "synthetic-harbor.mp4", href: "https://tngo.tv/studio?director=harbor&source=source_1" },
  ]);
  assert.deepEqual(await client.newsroomDraft(job), receipt);
  assert.equal((await f.newsroom.studioArticle(receipt.id)).version, article.version);
  assert.ok(
    calls
      .filter((call) => call.method === "POST")
      .every(
        (call) => call.path === "/api/studio/news" && call.type.startsWith("multipart/form-data"),
      ),
  );
  assert.ok(calls.every((call) => !call.path.includes("publish")));
  const input = await directorDraftInput(job);
  assert.equal(input.version, undefined);
  assert.equal(input.action, undefined);
  assert.equal(input.state, undefined);
  const form = new FormData();
  form.set("article", JSON.stringify(input));
  const denied = await asCustomer("viewer@fixture.test", "clerk:viewer", () =>
    f.route.POST(
      new Request(origin + "/api/studio/news", { method: "POST", headers: { origin }, body: form }),
    ),
  );
  assert.equal(denied.status, 403);
  const crossOrigin = await ownerRun(() =>
    f.route.POST(
      new Request(origin + "/api/studio/news", {
        method: "POST",
        headers: { origin: "https://external.invalid" },
        body: form,
      }),
    ),
  );
  assert.equal(crossOrigin.status, 403);
  assert.equal((await f.newsroom.studioArticle(receipt.id)).state, "Draft");
});

test("newsroom keeps private source links on draft edits and rejects injected destinations", async (t) => {
  const f = await setup(t);
  const href = "https://tngo.tv/studio?director=harbor&source=source_1";
  assert.deepEqual(
    f.newsroom.studioBody([{ type: "p", text: "Original footage", sourceHref: href }]),
    [{ type: "p", spans: [{ t: "Original footage", href }] }],
  );
  for (const value of [
    "javascript:alert(1)",
    "https://external.invalid/studio?director=harbor&source=source_1",
    "https://tngo.tv/studio?director=harbor&source=source_1&token=secret",
    "https://tngo.tv/news?director=harbor&source=source_1",
  ])
    assert.throws(() =>
      f.newsroom.studioBody([{ type: "p", text: "Original", sourceHref: value }]),
    );
});
