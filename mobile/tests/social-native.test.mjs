import test from "node:test";
import assert from "node:assert/strict";
import { createTransport, allowedPath, readLessonFile } from "../src/transport.ts";
import {
  parseSocialFeed,
  parseSocialDetail,
  parseSocialProfile,
  parseSocialOwnedChannels,
  parseSocialProfilePage,
  parseSocialFilms,
  parseSocialStories,
  parseSocialConnections,
  socialFlarePagePath,
  socialImagePath,
  socialPathAllowed,
} from "../src/social-data.ts";
import { cropGeometry, createCropGesture } from "../src/flare-crop.ts";
const image = { id: "image_1", width: 1080, height: 1350, alt: "", position: 0 };
const flare = {
  id: "flare_1",
  profile_id: "profile_1",
  name: "Member",
  type: "viewer",
  verified: 0,
  caption: "",
  tags_json: "[]",
  created_at: "2026-10-26T20:00:00Z",
  status: "published",
  visibility: "public",
  version: 1,
  images: [image],
  hit: 0,
  miss: 0,
  flip: 0,
  bunker: 0,
  mine: null,
  saved: 0,
  flipped: 0,
};

test("native Social keeps server order, role and reaction state and rejects malformed media", () => {
  const feed = parseSocialFeed({ items: [{ ...flare, id: "flare_2" }, flare] });
  assert.deepEqual(
    feed.map((f) => f.id),
    ["flare_2", "flare_1"],
  );
  assert.equal(
    parseSocialProfile({ id: "profile_1", name: "Member", bio: "", type: "viewer", verified: 0 })
      .verified,
    false,
  );
  assert.throws(() => parseSocialFeed({ items: [flare, flare] }), { code: "INVALID_RESPONSE" });
  assert.throws(
    () =>
      parseSocialDetail({ flare: { ...flare, images: [{ ...image, width: 1920, height: 1080 }] } }),
    { code: "INVALID_RESPONSE" },
  );
  assert.throws(() => parseSocialDetail({ flare: { ...flare, status: "removed" } }), {
    code: "INVALID_RESPONSE",
  });
  assert.throws(
    () => parseSocialProfile({ id: "profile_1", name: "Member", type: "owner", verified: 1 }),
    { code: "INVALID_RESPONSE" },
  );
});

test("Social requests use only exact authorized route shapes and no identity/origin headers", async () => {
  const calls = [];
  const api = createTransport(
    "https://tngo.tv",
    async () => "local-session",
    async (url, options) => {
      calls.push({ url, options });
      return Response.json({ flare });
    },
  );
  const saved = await api.request("/api/social/flares", parseSocialDetail, {
    body: {
      id: "flare_1",
      caption: "",
      images: [{ id: "image_1", alt: "" }],
      tags: [],
      visibility: "public",
      status: "published",
    },
    idempotencyKey: "request_1",
  });
  assert.equal(saved.id, "flare_1");
  assert.equal(calls[0].options.headers.Origin, undefined);
  assert.equal(calls[0].options.headers["Sec-Fetch-Site"], undefined);
  assert.equal(calls[0].options.headers.Authorization, "Bearer local-session");
  for (const path of [
    "/api/social/moderation",
    "/api/social/profiles/profile_1/role",
    "/api/social/images/image_1?width=9999",
    "/api/social/profiles?q=one&q=two",
    "/api/social/feed?role=owner",
    "/api/social/flares/../secrets",
  ])
    assert.equal(allowedPath(path), false, path);
  assert.equal(socialPathAllowed("/api/social/profiles/profile_1/follow", true, "POST"), true);
  assert.equal(socialPathAllowed("/api/social/profiles/profile_1/follow", true, "PUT"), false);
  assert.equal(socialImagePath("image_1", 350), "/api/social/images/image_1?width=350");
});

test("raw media cannot be posted outside Social images or fetched without authenticated image scope", async () => {
  let sent = 0;
  const api = createTransport(
    "https://tngo.tv",
    async () => "local-session",
    async () => {
      sent++;
      return Response.json({});
    },
  );
  await assert.rejects(
    api.request("/api/social/flares", (v) => v, { body: new Uint8Array(24), idempotencyKey: "x" }),
    { code: "FORBIDDEN" },
  );
  await assert.rejects(
    api.request("/api/social/images/image_1?width=350", (v) => v, {
      response: "image",
      auth: "optional",
    }),
    { code: "FORBIDDEN" },
  );
  await assert.rejects(
    api.request(
      "/api/academy/learner/courses/course_00000000-0000-4000-8000-000000000001/lessons/lesson_00000000-0000-4000-8000-000000000101/file",
      (v) => v,
      { response: "image" },
    ),
    { code: "FORBIDDEN" },
  );
  assert.equal(sent, 0);
  const signedOut = createTransport(
    "https://tngo.tv",
    async () => null,
    async () => {
      sent++;
      return Response.json({});
    },
  );
  await assert.rejects(
    signedOut.request("/api/social/images/image_1?width=350", (v) => v, { response: "image" }),
    { code: "AUTH_REQUIRED" },
  );
  assert.equal(sent, 0);
});

test("Social image reads reject non-image payloads and oversize responses without weakening lesson files", async () => {
  await assert.rejects(
    readLessonFile(new Response("%PDF-", { headers: { "content-type": "application/pdf" } }), true),
    { code: "INVALID_RESPONSE" },
  );
  await assert.rejects(
    readLessonFile(new Response("RIFF", { headers: { "content-type": "image/webp" } }), true),
    { code: "INVALID_RESPONSE" },
  );
  await assert.rejects(
    readLessonFile(
      new Response("", {
        headers: { "content-type": "image/webp", "content-length": String(13 * 1024 * 1024) },
      }),
      true,
    ),
    { code: "INVALID_RESPONSE" },
  );
  await assert.rejects(
    readLessonFile(
      new Response("not an image", { headers: { "content-type": "text/html" } }),
      true,
    ),
    { code: "INVALID_RESPONSE" },
  );
});

test("manual crop geometry stays inside source pixels and always emits a 4:5 integer rectangle", () => {
  for (const [w, h] of [
    [1080, 1920],
    [1920, 1080],
    [1000, 1000],
    [240, 300],
    [4, 5],
  ])
    for (const zoom of [1, 2, 6])
      for (const x of [-10000, 0, 10000])
        for (const y of [-10000, 0, 10000]) {
          const g = cropGeometry(w, h, 350, { zoom, x, y }),
            r = g.source;
          assert.equal(r.width * 5, r.height * 4);
          assert.ok(Number.isInteger(r.originX) && Number.isInteger(r.originY));
          assert.ok(
            r.originX >= 0 &&
              r.originY >= 0 &&
              r.originX + r.width <= w &&
              r.originY + r.height <= h,
          );
          assert.ok(g.display.width >= 350 && g.display.height >= 437.5);
        }
  assert.throws(() => cropGeometry(0, 100, 350, { zoom: 1, x: 0, y: 0 }), {
    code: "INVALID_RESPONSE",
  });
});

test("crop gestures keep successive drags and pinch zooms without resetting to their initial position", () => {
  const model = createCropGesture(1920, 1080, 350);
  model.sync({ zoom: 1, x: 0, y: 0 });
  model.begin([{ pageX: 0, pageY: 0 }], 0, 0);
  const moved = model.move([{ pageX: 40, pageY: 0 }], 40, 0);
  assert.equal(moved.x, 40);
  model.end();
  model.begin([{ pageX: 0, pageY: 0 }], 0, 0);
  const movedAgain = model.move([{ pageX: 20, pageY: 0 }], 20, 0);
  assert.equal(movedAgain.x, 60);
  model.end();
  model.begin(
    [
      { pageX: 0, pageY: 0 },
      { pageX: 100, pageY: 0 },
    ],
    0,
    0,
  );
  const zoomed = model.move(
    [
      { pageX: 0, pageY: 0 },
      { pageX: 200, pageY: 0 },
    ],
    0,
    0,
  );
  assert.equal(zoomed.zoom, 2);
  assert.equal(zoomed.x, 60);
});

test("feedback multipart stays authenticated and scoped without forging browser origin or content type", async () => {
  const calls = [];
  const api = createTransport(
    "https://tngo.tv",
    async () => "local-session",
    async (url, options) => {
      calls.push({ url, options });
      return Response.json({ id: "feedback_1" });
    },
  );
  const body = new FormData();
  body.append("message", "Feedback");
  body.append("url", "https://tngo.tv/social");
  body.append("width", "390");
  await api.request("/api/feedback", (v) => v, { body, idempotencyKey: "feedback_1" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.body, body);
  assert.equal(calls[0].options.headers["Content-Type"], undefined);
  assert.equal(calls[0].options.headers.Origin, undefined);
  await assert.rejects(
    api.request("/api/social/flares", (v) => v, { body, idempotencyKey: "x" }),
    { code: "FORBIDDEN" },
  );
  assert.equal(calls.length, 1);
});

test("uncertain Flare saves reconcile the exact identity, version, tags and ordered images before retry", async () => {
  const { reconcileFlareSave } = await import("../src/flare-save.ts");
  const before = parseSocialDetail({ flare: { ...flare, status: "draft", version: 4 } });
  const snapshot = {
    id: before.id,
    version: 4,
    caption: "Updated",
    status: "published",
    visibility: "public",
    images: [{ id: image.id, alt: "" }],
    tags: [{ type: "brand", value: "TNGO" }],
  };
  assert.equal(
    reconcileFlareSave(snapshot, before),
    "retry",
    "an unchanged server version permits an explicit retry with the same post identity",
  );
  const after = { ...before, ...snapshot, version: 5 };
  assert.equal(reconcileFlareSave(snapshot, after), "saved");
  assert.equal(reconcileFlareSave(snapshot, { ...after, version: 6 }), "conflict");
  assert.equal(reconcileFlareSave(snapshot, { ...after, tags: [] }), "conflict");
  assert.equal(reconcileFlareSave(snapshot, { ...after, id: "different" }), "conflict");
});

test("profile collections use the exact published read routes and reject writes or arbitrary media queries", () => {
  for (const path of [
    "/api/social/profiles/profile_1/media?kind=films",
    "/api/social/profiles/profile_1/media?kind=stories",
    "/api/social/profiles/profile_1/connections?mode=followers",
    "/api/social/profiles/profile_1/connections?mode=following&beforeName=Member&beforeId=profile_2",
  ]) {
    assert.equal(socialPathAllowed(path, false, "GET"), true, path);
    assert.equal(socialPathAllowed(path, true, "POST"), false, path);
  }
  for (const path of [
    "/api/social/profiles/profile_1/media?kind=flares",
    "/api/social/profiles/profile_1/media?kind=stories&role=owner",
    "/api/social/profiles/profile_1/connections?mode=discover",
    "/api/social/profiles/profile_1/connections?mode=followers&beforeId=profile_2",
  ])
    assert.equal(socialPathAllowed(path, false, "GET"), false, path);
  const films = parseSocialFilms({
    items: [
      {
        id: "film_1",
        title: "Marksmanship",
        image: "/media/film_1.webp",
        href: "/watch/films/film_1",
      },
    ],
  });
  assert.equal(films[0].id, "film_1");
  assert.throws(
    () =>
      parseSocialFilms({
        items: [{ id: "film_1", title: "Marksmanship", href: "https://outside.invalid" }],
      }),
    { code: "INVALID_RESPONSE" },
  );
  assert.deepEqual(
    parseSocialStories({ stories: [], items: [{ id: "untyped_legacy_media" }] }),
    [],
    "untyped legacy items cannot enter the 9:16 story viewer",
  );
});
test("profile connection cursors bind the last server record and courses retain exact cover binding", () => {
  const person = { id: "profile_2", name: "Member", type: "viewer", verified: 0, following: 0 };
  const connections = parseSocialConnections({
    profiles: [person],
    next: { id: person.id, name: person.name },
  });
  assert.equal(connections.next.id, person.id);
  assert.throws(
    () =>
      parseSocialConnections({ profiles: [person], next: { id: "profile_3", name: person.name } }),
    { code: "INVALID_RESPONSE" },
  );
  const course = {
    id: "course_11111111-1111-4111-8111-111111111111",
    slug: "marksmanship",
    title: "Marksmanship",
    coverUrl: "/api/academy/covers/marksmanship",
  };
  const page = parseSocialProfilePage({ profile: person, items: [], courses: [course] });
  assert.equal(page.courses[0].cover, "https://tngo.tv/api/academy/covers/marksmanship");
  assert.equal(
    parseSocialProfilePage({
      profile: person,
      items: [],
      courses: [{ ...course, coverUrl: "/api/academy/covers/another-course" }],
    }).courses[0].cover,
    null,
  );
});

test("feed and profile pagination bind timestamp and identity together without broadening image or write routes", () => {
  const cursor = { createdAt: "2026-10-26T20:00:00Z", id: "flare_1" };
  for (const profile of [null, "profile_1"]) {
    const path = socialFlarePagePath(profile, "discover", cursor);
    assert.equal(socialPathAllowed(path, false, "GET"), true, path);
    assert.equal(socialPathAllowed(path, true, "POST"), false, path);
    assert.ok(path.includes("beforeId=flare_1"));
  }
  assert.equal(
    socialPathAllowed("/api/social/feed?mode=discover&beforeId=flare_1", false, "GET"),
    false,
  );
  assert.equal(
    socialPathAllowed("/api/social/feed?mode=discover&before=2026-10-26", false, "GET"),
    false,
  );
  assert.equal(
    socialPathAllowed("/api/social/profiles/profile_1/flares?beforeId=flare_1", false, "GET"),
    false,
  );
  assert.throws(() => socialFlarePagePath(null, "discover", { ...cursor, id: "../other" }), {
    code: "INVALID_RESPONSE",
  });
  assert.equal(socialPathAllowed("/api/social/stories?mode=bunker", false, "GET"), true);
  assert.equal(socialPathAllowed("/api/social/feed?mode=bunker", false, "GET"), false);
  assert.equal(socialPathAllowed("/api/social/profiles?mode=bunker", false, "GET"), false);
});

test("native profile setup selects only real owned channel records and never decodes client-assignable role grants", () => {
  const channels = parseSocialOwnedChannels({
    channels: [{ id: "channel_1", name: "TNGO", type: "brand", verified: 1 }],
    role: "owner",
  });
  assert.deepEqual(channels, [{ id: "channel_1", name: "TNGO" }]);
  assert.throws(() => parseSocialOwnedChannels({ channels: [{ id: "../other", name: "TNGO" }] }), {
    code: "INVALID_RESPONSE",
  });
  assert.throws(
    () =>
      parseSocialOwnedChannels({
        channels: [
          { id: "channel_1", name: "TNGO" },
          { id: "channel_1", name: "TNGO" },
        ],
      }),
    { code: "INVALID_RESPONSE" },
  );
});

// Execute the production components with controlled hooks. No native/provider claims.
async function socialComponent(name, extra = {}) {
  const { readFile } = await import("node:fs/promises");
  const ts = (await import("typescript")).default;
  const source = await readFile(new URL("../src/social-screens.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile(
    "social-screens.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = ast.statements
    .filter((n) => ts.isFunctionDeclaration(n) && n.name?.text === name)
    .map((n) => n.getFullText(ast))
    .join("\n");
  const state = [];
  let cursor = 0,
    pending;
  const h = (type, props, ...children) => ({ type, props: props ?? {}, children });
  const calls = [],
    navigation = [];
  const deps = {
    ...(await import("../src/social-data.ts")),
    h,
    React: { Fragment: "Fragment" },
    View: "View",
    Pressable: "Pressable",
    FlatList: "FlatList",
    Modal: "Modal",
    Identity: "Identity",
    SocialImage: "SocialImage",
    EmptyMedia: "EmptyMedia",
    ReactionAction: "Reaction",
    Copy: "Copy",
    Action: "Action",
    ReportButton: "ReportButton",
    MutationError: "MutationError",
    TngoIcon: "TngoIcon",
    SocialInput: "SocialInput",
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = initial;
      return [
        state[i],
        (value) => {
          state[i] = typeof value === "function" ? value(state[i]) : value;
        },
      ];
    },
    useFeedMode: () => "light",
    useFeedColors: () => ({ text: "#0B0D0C", panel: "#FFFFFF", deep: "#000000" }),
    useSocialMutation: () => ({
      blocked: false,
      allowed: true,
      run: (task) => (pending = task(new AbortController().signal)),
    }),
    randomUUID: () => crypto.randomUUID(),
    AppError: (await import("../src/contracts.ts")).AppError,
    Share: {
      share: (value) => {
        calls.push({ share: value });
        return Promise.resolve({});
      },
    },
    SITE: "https://tngo.tv",
    ...extra,
  };
  delete deps[name];
  const key = `feed_test_${crypto.randomUUID()}`;
  globalThis[key] = deps;
  const code = ts.transpileModule(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
      },
    },
  ).outputText;
  let component;
  try {
    component = (
      await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)
    )[name];
  } finally {
    delete globalThis[key];
  }
  return {
    calls,
    navigation,
    settle: () => pending,
    render(props) {
      cursor = 0;
      return component(props);
    },
  };
}
const treeNodes = (tree) =>
  !tree || typeof tree !== "object"
    ? []
    : Array.isArray(tree)
      ? tree.flatMap(treeNodes)
      : [tree, ...tree.children.flatMap(treeNodes)];

test("Feed actions preserve reaction writes, message attachment navigation, sharing and block consent", async () => {
  const ui = await socialComponent("FlareCard");
  let reloads = 0;
  const api = {
    async request(path, parse, options) {
      ui.calls.push({ path, options });
      return parse(path.endsWith("/reaction") ? { flare } : { ok: true });
    },
  };
  const props = {
    api,
    flare: parseSocialDetail({ flare }),
    width: 350,
    reload: () => reloads++,
    navigate: {
      messages: (...args) => ui.navigation.push(args),
      profile() {},
      flare() {},
      editDraft() {},
    },
  };
  let tree = ui.render(props),
    nodes = treeNodes(tree);
  const row = nodes.find((n) => n.props.accessibilityLabel === "Flare reactions");
  assert.equal(row.props.style.flexDirection, "row");
  assert.deepEqual(
    row.children.flat().map((n) => n.props.name),
    ["hit", "miss", "flip", "bunker"],
  );
  for (const name of ["hit", "miss", "bunker"]) {
    nodes.find((n) => n.type === "Reaction" && n.props.name === name).props.onPress();
    await ui.settle();
    const call = ui.calls.at(-1);
    assert.equal(call.path, "/api/social/flares/flare_1/reaction");
    assert.deepEqual(call.options.body, { action: name, on: true });
    assert.ok(call.options.idempotencyKey);
  }
  assert.equal(reloads, 3);
  assert.equal(
    nodes.some((n) => n.props.label === "Block profile"),
    false,
    "block is behind More",
  );
  nodes.find((n) => n.props.accessibilityLabel === "More actions").props.onPress();
  nodes = treeNodes(ui.render(props));
  nodes.find((n) => n.props.label === "Block profile").props.onPress();
  await ui.settle();
  assert.equal(ui.calls.at(-1).path, "/api/social/profiles/profile_1/block");
  assert.deepEqual(ui.calls.at(-1).options.body, { on: true });
  nodes.find((n) => n.props.label === "Send in a message").props.onPress();
  assert.deepEqual(ui.navigation, [[undefined, "flare_1"]]);
  nodes.find((n) => n.props.label === "Share").props.onPress();
  assert.deepEqual(ui.calls.at(-1).share, { message: "https://tngo.tv/social/flares/flare_1" });
  assert.equal(
    ui.calls.some((c) => c.path?.includes("/messages")),
    false,
    "Feed delegates existing message navigation; it does not send messages",
  );
  const draft = treeNodes(ui.render({ ...props, flare: { ...props.flare, status: "draft" } }));
  assert.ok(draft.filter((n) => n.type === "Reaction").every((n) => n.props.disabled));
});

test("shared ReportButton retains explicit single-target message reporting and performs no automatic write", async () => {
  const ui = await socialComponent("ReportButton");
  const props = {
    api: {
      async request(path, parse, options) {
        ui.calls.push({ path, options });
        return parse({ id: "report_1" });
      },
    },
    type: "message",
    id: "message_1",
  };
  let nodes = treeNodes(ui.render(props));
  assert.equal(ui.calls.length, 0);
  assert.equal(nodes.find((n) => n.props.label === "Send report").props.disabled, true);
  nodes.find((n) => n.props.label === "Report").props.onPress();
  nodes = treeNodes(ui.render(props));
  nodes.find((n) => n.props.label === "Spam").props.onPress();
  nodes = treeNodes(ui.render(props));
  assert.equal(ui.calls.length, 0, "choosing a reason is not consent to submit");
  nodes.find((n) => n.props.label === "Send report").props.onPress();
  await ui.settle();
  assert.deepEqual(
    ui.calls.map((c) => [c.path, c.options.body]),
    [
      [
        "/api/social/reports",
        { targetType: "message", targetId: "message_1", reason: "Spam", details: "" },
      ],
    ],
  );
});

test("Story rings reject duplicated identities without widening existing message transport paths", () => {
  assert.throws(
    () =>
      parseSocialStories({
        stories: [
          { id: "story_1", name: "Member", caption: "", poster: null },
          { id: "story_1", name: "Member", caption: "", poster: null },
        ],
      }),
    { code: "INVALID_RESPONSE" },
  );
  // Only who may be messaged. Chats go through their own encrypted route.
  assert.equal(socialPathAllowed("/api/social/messages", false, "GET"), true);
  assert.equal(socialPathAllowed("/api/social/messages/profile_1", true, "POST"), false);
  assert.equal(socialPathAllowed("/api/social/messages/profile_1", false, "GET"), false);
});
