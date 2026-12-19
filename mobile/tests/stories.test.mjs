import test from "node:test";
import assert from "node:assert/strict";
import { createTransport } from "../src/transport.ts";
import { parseStoryUpload } from "../src/story-data.ts";
import { socialPathAllowed } from "../src/social-data.ts";
test("native Story routes permit authenticated create/status/publish without opening unrelated mutations", () => {
  for (const path of [
    "/api/social/stories",
    "/api/social/stories/story/status",
    "/api/social/stories/story/publish",
  ])
    assert.equal(socialPathAllowed(path, true, "POST"), true);
  for (const path of [
    "/api/social/stories/story/delete",
    "/api/social/stories?profile=another",
    "/api/social/stories/story/publish?visibility=public",
  ])
    assert.equal(socialPathAllowed(path, true, "POST"), false);
  assert.equal(socialPathAllowed("/api/social/stories/story/publish", true, "PUT"), false);
});
test("native Story upload sends private MP4 bytes once with a stable retry key and no browser identity", async () => {
  let calls = 0;
  const bytes = new Uint8Array([0, 0, 0, 12, 102, 116, 121, 112, 105, 115, 111, 109]);
  const api = createTransport(
    "https://tngo.tv",
    async () => "local-token",
    async (url, options) => {
      calls++;
      assert.equal(url.pathname, "/api/social/stories");
      assert.equal(options.headers["Content-Type"], "video/mp4");
      assert.equal(options.headers["Idempotency-Key"], "story-request-1234");
      assert.equal(options.headers.Origin, undefined);
      assert.equal(options.credentials, "omit");
      assert.deepEqual(new Uint8Array(options.body), bytes);
      return Response.json({ id: "story", status: "processing" });
    },
  );
  assert.equal(
    (
      await api.request("/api/social/stories", parseStoryUpload, {
        body: bytes,
        idempotencyKey: "story-request-1234",
      })
    ).status,
    "processing",
  );
  assert.equal(calls, 1);
});
test("binary Story writes stay bounded and require a session; arbitrary binary endpoints stay closed", async () => {
  let calls = 0;
  const api = createTransport(
    "https://tngo.tv",
    async () => null,
    async () => {
      calls++;
      throw Error("Unexpected transport");
    },
  );
  for (const [path, bytes, auth] of [
    ["/api/social/stories", new Uint8Array(20 * 1024 * 1024 + 1)],
    ["/api/social/stories", new Uint8Array(4), "optional"],
    ["/api/social/messages/peer", new Uint8Array(4)],
    ["/api/social/stories", new Uint8Array(0)],
  ])
    await assert.rejects(
      api.request(path, parseStoryUpload, {
        body: bytes,
        auth,
        idempotencyKey: "story-request-1234",
      }),
    );
  await assert.rejects(
    api.request("/api/social/stories", parseStoryUpload, {
      body: new Uint8Array(4),
      idempotencyKey: "story-request-1234",
    }),
    (e) => e.code === "AUTH_REQUIRED",
  );
  assert.equal(calls, 0);
});
test("Story processing state accepts only scoped IDs and explicit server states", () => {
  assert.equal(parseStoryUpload({ id: "story", status: "draft" }).status, "draft");
  for (const value of [
    { id: "../peer", status: "draft" },
    { id: "story", status: "ready" },
    { id: "story", status: "error", error: "https://private.invalid" },
  ])
    assert.throws(() => parseStoryUpload(value));
});

import { storyProgress, storyDestination, storyPlaybackDuration } from "../src/story-data.ts";

test("Story progress uses the playable range and clamps native time safely", () => {
  // /api/social/stories/:id/play returns the trimmed duration with source-relative offsets.
  assert.equal(storyPlaybackDuration(10, { start: 10, end: 20 }), 10);
  assert.equal(storyProgress(5, storyPlaybackDuration(10, { start: 10, end: 20 })), 0.5);
  assert.ok(
    Math.abs(storyPlaybackDuration(8.13, { start: 2.3456, end: 10.4765 }) - 8.1309) < 0.0001,
  );
  assert.throws(() => storyPlaybackDuration(50, { start: 10, end: 20 }), {
    code: "INVALID_RESPONSE",
  });
  assert.equal(storyPlaybackDuration(12, null), 12);
  for (const value of [-1, NaN, Infinity]) assert.equal(storyProgress(value, 12), 0);
  assert.equal(storyProgress(50, 12), 1);
  assert.equal(storyProgress(1, 0), 0);
  for (const edit of [
    { start: 10, end: 61 },
    { start: 10, end: 5 },
    { start: -1, end: 4 },
    { start: NaN, end: 4 },
  ])
    assert.throws(() => storyPlaybackDuration(50, edit), { code: "INVALID_RESPONSE" });
});

test("Story navigation keeps authorized ordering and stops at both sequence boundaries", () => {
  const ids = ["a", "b", "c"];
  assert.equal(storyDestination(ids, "b", -1), "a");
  assert.equal(storyDestination(ids, "b", 1), "c");
  assert.equal(storyDestination(ids, "a", -1), null);
  assert.equal(storyDestination(ids, "c", 1), null);
  assert.equal(storyDestination(ids, "missing", 1), null);
  assert.deepEqual(ids, ["a", "b", "c"]);
});

test("Story player advances from native playback events, pauses at trim end and ignores late callbacks", async () => {
  const { readFile } = await import("node:fs/promises"),
    ts = (await import("typescript")).default;
  const source = await readFile(new URL("../src/social-media.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile(
    "social-media.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = ast.statements
    .filter((n) => ts.isFunctionDeclaration(n) && n.name?.text === "ActiveStoryPlayer")
    .map((n) => n.getFullText(ast))
    .join("\n");
  const listeners = new Map(),
    cleanups = [],
    focus = [],
    times = [];
  let ended = 0,
    failed = 0,
    plays = 0,
    pauses = 0;
  const player = {
    playing: false,
    status: "readyToPlay",
    availableSubtitleTracks: [],
    subtitleTrack: null,
    currentTime: 0,
    play() {
      plays++;
    },
    pause() {
      pauses++;
    },
    addListener(event, callback) {
      listeners.set(event, callback);
      return {
        remove() {
          listeners.delete(event);
        },
      };
    },
  };
  const deps = {
    useVideoPlayer: (url, setup) => {
      assert.equal(url, "fixture-manifest");
      setup(player);
      return player;
    },
    useEvent: (_player, _event, initial) => initial,
    useRef: (value) => ({ current: value }),
    useCallback: (fn) => fn,
    useLayoutEffect: (fn) => {
      const cleanup = fn();
      if (cleanup) cleanups.push(cleanup);
    },
    useEffect: (fn) => {
      const cleanup = fn();
      if (cleanup) cleanups.push(cleanup);
    },
    useFocusEffect: (fn) => focus.push(fn()),
    seekPlayer: (p, time) => {
      p.currentTime = time;
    },
    h: (type, props, ...children) => ({ type, props, children }),
    View: "View",
    StoryWindow: "StoryWindow",
    Pressable: "Pressable",
    Copy: "Copy",
  };
  const key = `story_player_${crypto.randomUUID()}`;
  globalThis[key] = deps;
  const code = ts.transpileModule(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}\nexport {ActiveStoryPlayer};`,
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
      },
    },
  ).outputText;
  let ActiveStoryPlayer;
  try {
    ({ ActiveStoryPlayer } = await import(
      `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
    ));
  } finally {
    delete globalThis[key];
  }
  ActiveStoryPlayer({
    manifest: "fixture-manifest",
    edit: { start: 10, end: 20 },
    onTime: (time) => times.push(time),
    onEnd: () => ended++,
    onFail: () => failed++,
  });
  assert.equal(player.staysActiveInBackground, false);
  assert.equal(player.currentTime, 10);
  assert.equal(plays, 1);
  const tick = listeners.get("timeUpdate"),
    end = listeners.get("playToEnd");
  tick({ currentTime: 15 });
  assert.deepEqual(times, [5]);
  assert.equal(ended, 0);
  tick({ currentTime: 20 });
  end();
  assert.equal(ended, 1);
  assert.equal(pauses, 1);
  focus.forEach((fn) => fn());
  assert.equal(pauses, 2, "blur must pause the current native player");
  cleanups.forEach((fn) => fn());
  const count = times.length;
  tick({ currentTime: 16 });
  end();
  assert.equal(times.length, count);
  assert.equal(ended, 1);
  assert.equal(listeners.size, 0);
  assert.equal(failed, 0);
});
