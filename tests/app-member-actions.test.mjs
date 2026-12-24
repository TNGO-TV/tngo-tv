/** What a member does in the phone app, sent by the app's own request code to the built website.
 * The app is not a browser: it sends its token and no Origin. */
import test from "node:test";
import assert from "node:assert/strict";
import { chatWorker } from "./helpers/chat-worker.mjs";
import { filmPage, FILM_ID, seedFilm } from "../mobile/e2e/film.mjs";
import { SHOW_ID, seedShows } from "../mobile/e2e/show.mjs";
import { nextChannel, parseSentMessage, parseShow, showPath } from "../mobile/src/live-shopping.ts";
import { allowedPath, createTransport } from "../mobile/src/transport.ts";
import { parseFilmActions } from "../mobile/src/film-actions.ts";

const uuid = "11111111-1111-4111-8111-111111111111";
const course = `/api/academy/learner/courses/course_${uuid}`;
const preview = `/api/academy/courses/course_${uuid}/preview/lesson_${uuid}`;
/** Every address the app may write to, beside chat and account deletion. */
const writes = [
  "/api/mobile/v1/alerts",
  ...["me", "flares", "images", "reports", "comments", "notifications", "stories"].map(
    (area) => `/api/social/${area}`,
  ),
  "/api/social/profiles/fixture_p2/follow",
  "/api/social/profiles/fixture_p2/block",
  "/api/social/flares/fixture_flare_1/reaction",
  "/api/social/comments/fixture_comment_1/reaction",
  "/api/social/comments/fixture_comment_1/delete",
  ...["play", "status", "publish"].map((action) => `/api/social/stories/fixture/${action}`),
  `/api/v1/watch/${FILM_ID}/actions`,
  `/api/v1/live-shopping/shows/${SHOW_ID}/messages`,
  `/api/v1/live-shopping/shows/${SHOW_ID}/messages/hello/report`,
  `${course}/progress`,
  ...["content", "notes", "forum"].map((tool) => `${course}/lessons/lesson_${uuid}/${tool}`),
  `${preview}/content`,
  `${preview}/view`,
];
const method = (path) => (path.startsWith("/api/v1/watch/") ? "PUT" : "POST");

test("the site accepts what members do in the app, and nothing a browser could be tricked into", async (t) => {
  const worker = await chatWorker(undefined, {
    pages: [filmPage],
    seedDatabase: (db) => {
      seedFilm(db);
      seedShows(db, { onAir: true });
    },
  });
  t.after(() => worker.close());
  const token = worker.issuer.token("user_fixturesocial");
  const send = (path, headers, body = {}, verb = method(path)) =>
    worker.runtime.dispatchFetch(worker.origin + path, {
      method: verb,
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const refused = async (response) =>
    response.status === 403 && (await response.json()).error === "ORIGIN_FORBIDDEN";
  const bearer = { authorization: `Bearer ${token}` };

  await t.test("follow, Hit, comment, delete, film and profile actions are saved", async () => {
    const api = createTransport(
      "https://tngo.tv",
      async () => token,
      (url, init) =>
        worker.runtime.dispatchFetch(worker.origin + url.pathname + url.search, {
          method: init.method,
          headers: init.headers,
          body: init.body,
        }),
    );
    const act = (path, body, validate = (value) => value) =>
      api.request(path, validate, {
        body,
        idempotencyKey: crypto.randomUUID(),
        ...(method(path) === "PUT" ? { method: "PUT" } : {}),
      });
    const read = (path) => api.request(path, (value) => value);
    await act("/api/social/profiles/fixture_p2/follow", { on: true });
    assert.ok((await read("/api/social/profiles/fixture_p2")).profile.following);
    await act("/api/social/flares/fixture_flare_1/reaction", { action: "hit", on: true });
    await act("/api/social/comments", {
      targetType: "flare",
      targetId: "fixture_flare_1",
      body: "Sent from the app",
      parentId: null,
    });
    const said = async () => JSON.stringify(await read("/api/social/comments/fixture_flare_1"));
    assert.match(await said(), /Sent from the app/);
    await act("/api/social/comments/fixture_comment_1/delete", {});
    assert.doesNotMatch(await said(), /Which load/);
    await act("/api/social/me", { name: "Range Day", bio: "Changed in the app" });
    assert.equal((await read("/api/social/me")).profile.bio, "Changed in the app");
    const film = `/api/v1/watch/${FILM_ID}/actions`;
    const saved = await act(film, { kind: "hit", active: true }, parseFilmActions);
    assert.equal(saved.reaction, "hit");

    const { signal } = new AbortController();
    const channel = await nextChannel(api, undefined, signal);
    assert.equal(channel.live.id, SHOW_ID);
    assert.deepEqual(
      channel.live.products.map((item) => [item.name, item.offer?.priceMinor ?? null]),
      [
        ["Journey scope", 129900],
        ["Journey rifle", null],
        ["Journey cap", 2500],
      ],
      "a gun never has a price in the app",
    );
    const asked = await act(
      showPath(SHOW_ID, "/messages"),
      { text: "Is it in stock?" },
      parseSentMessage,
    );
    assert.equal(asked.text, "Is it in stock?");
    const recording = await api.request(showPath("journey-past"), parseShow);
    assert.deepEqual(
      recording.past.products.map((item) => Boolean(item.offer)),
      [true, false],
    );
  });

  await t.test("every address the app writes to is open to the app only", async () => {
    for (const path of writes) {
      assert.equal(allowedPath(path, true, method(path)), true, path);
      assert.equal(await refused(await send(path, bearer)), false, path);
      for (const browser of [
        { cookie: `__session=${token}` },
        { origin: "https://untrusted.invalid" },
        { referer: "https://untrusted.invalid/" },
        { "sec-fetch-site": "cross-site" },
        { "sec-fetch-mode": "no-cors" },
      ])
        assert.notEqual((await send(path, { ...bearer, ...browser })).status, 200, path);
    }
  });

  await t.test("a missing or wrong token changes nothing", async () => {
    const path = "/api/social/profiles/fixture_p3/follow";
    for (const headers of [
      {},
      { authorization: "Bearer invalid" },
      { authorization: `Bearer ${worker.issuer.token("user_fixturesocial", { exp: 1 })}` },
    ])
      assert.ok([401, 403].includes((await send(path, headers, { on: true })).status));
  });

  await t.test("the app's token opens no other write", async () => {
    for (const path of [
      "/api/social/messages/fixture_peer",
      "/api/shop/cart",
      "/api/studio/broadcasts",
    ]) {
      const { status } = await send(path, bearer);
      assert.ok([401, 403, 404, 405].includes(status), `${path} ${status}`);
    }
  });
});
