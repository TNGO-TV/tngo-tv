import assert from "node:assert/strict";
import test from "node:test";
import { asCustomer, getCustomerContext } from "./helpers/customer-context.mjs";
import { ownerIdentityAllowed } from "../lib/server/customer-context.ts";
import { loadD1Module, d1Fixture } from "./support/academy-d1-fixture.mjs";

const channel = "brand-studio/channels/[slug]";
const routes = [
  ["academy/enquiries", "POST"],
  ["academy/courses/[courseId]/reviews", "POST"],
  ["academy/certificates/[certificateId]", "GET"],
  ["academy/learner/courses/[courseId]/lessons/[lessonId]/h5p/[...path]", "GET POST"],
  ["academy-studio/workspace", "GET POST"],
  ["academy-studio/workspace/upload", "POST"],
  ["academy-studio/files", "POST"],
  ["academy-studio/h5p/[...path]", "GET POST"],
  ["studio/leads", "GET POST"],
  ["studio/creator-upload-reviews", "GET"],
  ["studio/news/access", "POST"],
  [channel + "/mux-uploads", "GET POST"],
  [channel + "/media-reviews", "GET"],
  [channel + "/captions", "GET POST"],
  [channel + "/social-links", "POST"],
  [channel + "/social-links/[linkId]", "PATCH"],
  [channel + "/flares/[flareId]", "DELETE"],
  [channel + "/connections/[connectionId]", "PATCH"],
];
const context = {
  params: Promise.resolve({
    courseId: "course",
    lessonId: "lesson",
    slug: "channel",
    path: ["results"],
    certificateId: "certificate",
  }),
};
const make = (route, method = "GET", origin = "https://tngo.tv") =>
  new Request("https://tngo.tv/api/" + route, { method, headers: { origin } });

async function services(t) {
  const f = await d1Fixture(t);
  const deps = { ...f.deps, ...f.core, getCustomerContext, ownerIdentityAllowed, env: {} };
  for (const name of [
    "request",
    "brand-studio",
    "studio",
    "academy-studio",
    "academy-learner",
    "media-original-access",
  ]) {
    Object.assign(deps, await loadD1Module("lib/server/" + name + ".ts", deps));
  }
  return { f, deps, load: (route) => loadD1Module("app/api/" + route + "/route.ts", deps) };
}

test("Academy and Studio route methods enforce sign-in and reject foreign write origins", async (t) => {
  const { load } = await services(t);
  for (const [path, methods] of routes) {
    const handlers = await load(path);
    for (const method of methods.split(" ")) {
      const call = (origin) => handlers[method](make(path, method, origin), context);
      const anonymous = await asCustomer(null, null, () => call());
      assert.equal(anonymous.status, 401, method + " " + path);
      if (method !== "GET") {
        const foreign = await asCustomer("member@example.test", "learner", () =>
          call("https://invalid.example"),
        );
        assert.equal(foreign.status, 403, method + " " + path);
      }
    }
  }
});

test("course assets require publication, video lessons require access and retired checkout remains closed", async (t) => {
  const { f, deps, load } = await services(t);
  const params = { params: Promise.resolve({ slug: "course" }) };
  const { apiError } = deps;
  const trailers = await loadD1Module("app/api/academy/trailers/[slug]/route.ts", {
    apiError,
    getPublishedAcademyCourse: f.core.getD1PublishedCourse,
    academyPlaybackResponse: () => new Response(null, { status: 204 }),
  });
  const covers = await loadD1Module("app/api/academy/covers/[slug]/route.ts", {
    getD1: () => f.db,
    env: {
      BUCKET: {
        get: async (key) => {
          assert.equal(key, "academy/cover");
          return { body: "image bytes", httpMetadata: { contentType: "image/png" } };
        },
      },
    },
  });
  f.raw.exec("UPDATE courses SET cover_key='academy/cover' WHERE id='course'");
  assert.equal((await trailers.GET(make("academy"), params)).status, 204);
  const image = await covers.GET(make("academy"), params);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/png");
  f.raw.exec("UPDATE courses SET status='draft' WHERE id='course'");
  assert.equal((await covers.GET(make("academy"), params)).status, 404);
  assert.equal((await trailers.GET(make("academy"), params)).status, 404);
  const video = await load("academy/h5p-video/[lessonId]");
  assert.equal((await video.GET(make("academy"), context)).status, 404);
  f.raw.exec("UPDATE lessons SET kind='video' WHERE id='lesson'");
  assert.equal(
    (await asCustomer(null, null, () => video.GET(make("academy"), context))).status,
    401,
  );
  const retired = await load("academy/checkout/[orderId]");
  const response = await retired.GET();
  assert.equal(response.status, 410);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("private originals and unpublished newsroom images never resolve for an absent record or visitor", async (t) => {
  const { deps, load } = await services(t);
  const args = {
    params: Promise.resolve({ originalId: "original_" + crypto.randomUUID(), partNumber: "1" }),
  };
  for (const [route, methods] of [
    ["studio/originals/[originalId]", ["GET", "POST"]],
    ["studio/originals/[originalId]/parts/[partNumber]", ["PUT"]],
  ]) {
    const handler = await load(route);
    for (const method of methods)
      assert.equal((await handler[method](make(route, method), args)).status, 404);
  }
  const newsroom = await loadD1Module("lib/server/newsroom.ts", {
    NEWS_COLUMNS: (await loadD1Module("lib/server/news.ts")).NEWS_COLUMNS,
    ...deps,
    launchManufacturerChannels: [],
  });
  const photo = await loadD1Module("app/api/studio/news/photo/route.ts", {
    ...deps,
    newsroomRole: newsroom.newsroomRole,
  });
  assert.equal(
    (await asCustomer(null, null, () => photo.GET(make("studio/news/photo")))).status,
    403,
  );
});
