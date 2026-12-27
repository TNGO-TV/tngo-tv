import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const { broadcastHls, createBroadcastRoom } = await load("app/live/broadcast.ts");
const show_id = "sports-finals";
const tenant_id = "tngo-official";
const stream_hls = "https://stream.mux.com/SportsFinals01.m3u8?token=a.b.c";
const state = (revision, extra = {}) => ({
  type: "state",
  state: {
    show_id,
    title: "Sports finals",
    status: "live",
    on_air: true,
    stream_hls,
    revision,
    ...extra,
  },
});
const delta = (base_revision, revision, patch = {}, extra = {}) => ({
  type: "delta",
  show_id,
  base_revision,
  revision,
  delta: patch,
  ...extra,
});
function rehearsal() {
  const sockets = [];
  const room = createBroadcastRoom({ show_id, tenant_id }, (url) => {
    const socket = {
      url,
      sent: [],
      send(message) {
        this.sent.push(message);
      },
      close() {
        this.closed = true;
      },
      receive(frame) {
        this.onmessage?.({ data: JSON.stringify(frame) });
      },
    };
    sockets.push(socket);
    return socket;
  });
  return { room, sockets };
}
test("review raw HLS before URL normalization", () => {
  for (const url of [
    stream_hls,
    "https://customer-sports.cloudflarestream.com/abc/manifest/video.m3u8",
  ])
    assert.equal(broadcastHls(url), url);
  for (const url of [
    null,
    {},
    stream_hls + "#x",
    stream_hls + "\n",
    ...[
      "http://stream.mux.com",
      "https://stream.mux.com.evil",
      "https://stream.mux.com:8443",
      "https://user@stream.mux.com",
      "https://mux.com",
      "https://customer-a.cloudflarestream.com.evil",
      "https://evil.com\\@stream.mux.com",
    ].map((host) => host + "/sports.m3u8"),
    ...["../", "a/../", "%2e%2e/", "%252e%252e/", "a\\", "%5c", "%00", "//", "x?x="].map(
      (p) => "https://stream.mux.com/" + p + "sports.m3u8",
    ),
  ])
    assert.equal(broadcastHls(url), null, String(url));
});
test("concurrent viewers share one room and receive only public broadcast fields", () => {
  const { room, sockets } = rehearsal();
  let calls = 0;
  const off = Array.from({ length: 50 }, () => room.subscribe(() => calls++));
  assert.equal(sockets.length, 1);
  const [s] = sockets;
  assert.equal(new URL(s.url).searchParams.get("show_id"), show_id);
  s.receive(state(1, { messages: ["private"], presenter: "Sports desk" }));
  s.receive(delta(1, 2, { cue: "Second half", chat: "private", revision: 2 }));
  assert.deepEqual(room.getSnapshot(), {
    title: "Sports finals",
    presenter: "Sports desk",
    cue: "Second half",
    stream_hls,
  });
  assert.equal(calls, 100);
  s.receive(delta(2, 3, { viewer_count: 40 }));
  assert.equal(calls, 100);
  s.receive(delta(3, 4, { on_air: false }));
  assert.equal(room.getSnapshot(), null);
  off.forEach((stop) => stop());
  assert.ok(s.closed);
});
test("coalesce gaps, reject stale and foreign frames, and recover after hibernation", () => {
  const { room, sockets } = rehearsal();
  const stop = room.subscribe(() => {});
  const [s] = sockets;
  s.receive(state(2, { sequence: 10 }));
  for (const frame of [
    state(3, { tenant_id: "foreign" }),
    state(5, { show_id: "other" }),
    delta(2, 3, { tenant_id: "other" }),
    delta(2, 3, { title: "private" }, { show_id: "other" }),
  ])
    s.receive(frame);
  assert.equal(room.getSnapshot().title, "Sports finals");
  for (let i = 0; i < 100; i++) s.receive(delta(2, 3, { title: "gap" }, { sequence: 12 }));
  assert.deepEqual(s.sent, ["sync"]);
  s.receive(state(1, { title: "old" }));
  s.receive(delta(2, 3, { title: "late" }, { sequence: 11 }));
  assert.equal(room.getSnapshot().title, "Sports finals");
  s.receive(state(5, { sequence: 14, title: "Final" }));
  s.receive(delta(6, 7));
  assert.equal(s.sent.length, 2);
  s.receive(state(7));
  s.receive(delta(7, 8, { stream_hls: "https://example.com/foo.m3u8" }));
  assert.equal(room.getSnapshot(), null);
  stop();
});
test("bounded timeout and reconnect retain explicit room, ignore old socket and cancel on unsubscribe", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { room, sockets } = rehearsal();
  const stop = room.subscribe(() => {});
  const [first] = sockets;
  first.receive(state(3));
  first.onclose();
  assert.equal(room.getSnapshot(), null);
  t.mock.timers.tick(2000);
  assert.equal(sockets[1].url, first.url);
  first.receive(state(10));
  sockets[1].receive(state(2));
  assert.equal(room.getSnapshot(), null);
  sockets[1].receive(state(4));
  assert.ok(room.getSnapshot());
  sockets[1].receive(delta(6, 7));
  for (let i = 0; i < 30; i++) t.mock.timers.tick(60000);
  assert.ok(sockets.length <= 5);
  assert.ok(sockets.at(-1).closed);
  stop();
});

test(
  "sports rehearsal plays in the site player, announces cues and clears on stop",
  { timeout: 60000 },
  async (t) => {
    const { build } = await import("esbuild");
    const { chromium } = await import("playwright");
    const { launchMediaBrowser } = await import("./support/browser.mjs");
    const { readFile } = await import("node:fs/promises");
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    const { outputFiles } = await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `
 import {createRoot} from "react-dom/client";
 import {Broadcast} from "./app/live/viewer";
 import {createBroadcastRoom} from "./app/live/broadcast";
 const room=createBroadcastRoom({show_id:"sports-finals",tenant_id:"tngo-official"},()=>window.fixture={close(){}});
 createRoot(document.querySelector("main")).render(<Broadcast room={room}/>);
 `,
      },
      bundle: true,
      write: false,
      outdir: "out",
      define: { "process.env.NODE_ENV": '"production"' },
      jsx: "automatic",
    });
    const browser = await launchMediaBrowser(chromium);
    t.after(() => browser.close());
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const fixture = new URL("./fixtures/broadcast-playback/", import.meta.url);
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === "https://sports.test")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><html lang="en"><title>Sports</title><main><h1>Sports</h1></main></html>',
        });
      const headers = { "access-control-allow-origin": "*" };
      if (url.origin === "https://stream.mux.com") {
        if (url.pathname === "/SportsFinals01.m3u8")
          return route.fulfill({
            headers,
            contentType: "application/vnd.apple.mpegurl",
            body: (await readFile(new URL("fixture.m3u8", fixture), "utf8"))
              .replace("#EXT-X-PLAYLIST-TYPE:VOD\n", "")
              .replace("#EXT-X-ENDLIST\n", ""),
          });
        if (/^\/segment-\d+\.mpegts$/.test(url.pathname))
          return route.fulfill({
            headers,
            contentType: "video/mp2t",
            body: await readFile(new URL(url.pathname.slice(1), fixture)),
          });
      }
      return route.abort();
    });
    await page.goto("https://sports.test");
    for (const file of outputFiles)
      if (file.path.endsWith(".css")) await page.addStyleTag({ content: file.text });
    await page.addScriptTag({ content: outputFiles.find((f) => f.path.endsWith(".js")).text });
    await page.waitForFunction(() => window.fixture?.onmessage !== undefined);
    const send = (frame) =>
      page.evaluate((frame) => window.fixture.onmessage({ data: JSON.stringify(frame) }), frame);
    await send(state(1, { presenter: "Sports desk", chat: "private" }));
    await page.getByText("Sports desk").waitFor();
    assert.equal((await new AxeBuilder({ page }).include("main").analyze()).violations.length, 0);
    await page.getByRole("button", { name: /play/i }).first().click();
    await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0);
    await send(delta(1, 2, { cue: "Half time" }));
    await page.getByRole("status").getByText("Half time").waitFor();
    assert.equal(await page.getByText("private").count(), 0);
    await send(delta(2, 3, { status: "ended" }));
    await page.locator("video").waitFor({ state: "detached" });
  },
);

test("public room selection requires one live row owned by TNGO and an approved manifest", async () => {
  const { publicBroadcast } = await load("lib/server/live-shopping.ts", { broadcastHls });
  const row = { show_id, tenant_id, status: "live", stream_hls, chat: "private" };
  for (const shows of [
    [],
    [row, row],
    [{ ...row, tenant_id: "other" }],
    [{ ...row, show_id: "other" }],
    [{ ...row, status: "draft" }],
    [{ ...row, stream_hls: "https://example.com/a.m3u8" }],
  ]) {
    assert.equal(await publicBroadcast(show_id, async () => Response.json({ shows })), null);
  }
  assert.deepEqual(
    await publicBroadcast(show_id, async (url, options) => {
      assert.equal(url, "https://zinzan.tervory.com/v1/zinzan/live/shows?tenant_id=tngo-official");
      assert.equal(options.redirect, "error");
      assert.equal(options.credentials, "omit");
      assert.ok(options.signal instanceof AbortSignal);
      return Response.json({ shows: [row] });
    }),
    { show_id, tenant_id },
  );
});

test("stale duplicate deltas never cause a resync; non-contiguous revisions require one", () => {
  const { room, sockets } = rehearsal();
  const stop = room.subscribe(() => {});
  const [s] = sockets;
  s.receive(state(1));
  s.receive(delta(1, 2, { cue: "Kickoff" }));
  s.receive(delta(1, 2, { cue: "duplicate" }));
  assert.deepEqual(s.sent, []);
  s.receive(delta(2, 5, { cue: "gap" }));
  assert.deepEqual(s.sent, ["sync"]);
  assert.equal(room.getSnapshot().cue, "Kickoff");
  stop();
});
