// Synthetic API responses are contract tests only, never a public catalogue or acceptance screenshot.
import test from "node:test";
import assert from "node:assert/strict";
import { allowedPath, createTransport } from "../src/transport.ts";
import { parseHome, homeSlots, matchesPublishedShape, publicHref, publicImage, parseCalendar, parseEvent, calendarPath, calendarDetailPath, validDate, eventDate } from "../src/public-content.ts";
import { createPublishedRead } from "../src/published-read.ts";
import { parseNews } from "../src/site-data.ts";
const event = (overrides = {}) => ({ id: "event-one", date: "2026-10-25", name: "Published event", discipline: "Discipline", location: "Location", image: "/media/event.jpg", imageWidth: 1920, imageHeight: 1080, link: "https://organizer.invalid/details", ...overrides });
const media = (slot, overrides = {}) => ({ slot, image: "/media/owner.jpg", muxPlaybackId: null, width: homeSlots[slot] * 1080, height: 1080, title: "Published title", alt: "Published photograph", href: "", ...overrides });
const signal = () => new AbortController().signal;

test("published rounded dimensions survive metadata and runtime image shape checks", () => {
  for (const [slot, width, height] of [["films", 1000, 563], ["intro", 1000, 562], ["stories", 563, 1000], ["flares", 1279, 1600]]) {
    const [item] = parseHome({ media: [media(slot, { width, height })], events: [] }).media;
    assert.equal(item?.slot, slot);
    // Used by Image.getSize in Home and the shared Picture, not just the response parser.
    assert.equal(matchesPublishedShape(width, height, homeSlots[slot]), true);
  }
  assert.equal(parseCalendar({ events: [event({ imageWidth: 1000, imageHeight: 563 })] })[0].image, "https://tngotv.com/media/event.jpg");
  for (const [width, height] of [[1000, 564], [1000, 561], [0, 563], [1000, 0], [NaN, 563], [Infinity, 563], [1000, Infinity], ["1000", 563]]) {
    assert.equal(matchesPublishedShape(width, height, 16 / 9), false);
    assert.equal(parseHome({ media: [media("films", { width, height })], events: [] }).media.length, 0);
  }
  assert.equal(matchesPublishedShape(1002, 1000, 1), false); // Shared contract is strictly below 0.002.
});

test("Home uses named published slots, ignores legacy defaults and unknown future slots", () => {
  const result = parseHome({ content: { hero: { title: "Legacy default" } }, media: [media("app-store"), media("app-icon"), media("google-play"), { ...media("films"), slot: "future-slot" }], events: [] });
  assert.deepEqual(result.media.map((item) => item.slot), ["app-store", "app-icon", "google-play"]);
  assert.equal(result.media.find((item) => item.slot === "app-icon").width / result.media.find((item) => item.slot === "app-icon").height, 1);
  assert.deepEqual(parseHome({ content: { hero: "Default" }, media: [], events: [] }), { media: [], events: [] });
  assert.throws(() => parseHome({ content: {} }), { code: "INVALID_RESPONSE" }); // Undeployed old contract is not silent success.
});
test("each optional store badge keeps 3:1 without an icon or another badge", () => {
  for (const slots of [["app-store"], ["google-play"], ["app-store", "google-play"], ["app-icon"]]) {
    const result = parseHome({ media: slots.map((slot) => media(slot)), events: [] });
    assert.deepEqual(result.media.map((item) => [item.slot, item.width / item.height]), slots.map((slot) => [slot, slot === "app-icon" ? 1 : 3]));
  }
});
test("Home rejects wrong shapes, duplicate or invented titles and never signs bare Mux IDs", () => {
  const result = parseHome({ media: [media("stories", { width: 1920, height: 1080 }), media("films", { title: "TNGO Test" }), media("flares"), media("flares"), media("hero-phone", { image: null, muxPlaybackId: "MuxPlayback123" })], events: [] });
  assert.deepEqual(result.media.map((item) => item.slot), ["flares", "hero-phone"]);
  assert.equal(result.media[1].image, null); assert.equal(result.media[1].manifest, undefined);
  assert.equal(publicImage("https://image.mux.com/Playback123/thumbnail.jpg"), null);
  assert.equal(publicImage("https://image.mux.com/Playback123/thumbnail.jpg?token=unit"), "https://image.mux.com/Playback123/thumbnail.jpg?token=unit");
});
test("public destinations preserve owner links and reject credential-bearing or executable URLs", () => {
  assert.equal(publicHref("https://tngo.tv/news#sport"), "/news#sport");
  assert.equal(publicHref("/calendar?month=2026-11"), "/calendar?month=2026-11");
  assert.equal(publicImage("https://cdn.publisher.invalid/real.jpg"), "https://cdn.publisher.invalid/real.jpg");
  for (const value of ["javascript:alert(1)", "http://publisher.invalid", "//publisher.invalid", "https://user:pass@publisher.invalid", "/../private", "/unsafe\\path"]) assert.equal(publicHref(value), null);
});
test("calendar keeps real event text when its original image is not 16:9", () => {
  const parsed = parseCalendar({ events: [event({ imageWidth: 6000, imageHeight: 4000, version: 9, actor: "private", published: 1 })] });
  assert.equal(parsed[0].image, null); assert.equal(parsed[0].name, "Published event");
  assert.equal(parsed[0].actor, undefined); assert.equal(parsed[0].version, undefined); assert.equal(parsed[0].published, undefined);
  assert.deepEqual(parseCalendar({ events: [] }), []);
});
test("calendar validates exact dates, stable date/ID ordering and detail identity", () => {
  assert.equal(validDate("2026-02-29"), false); assert.equal(validDate("2028-02-29"), true); assert.equal(validDate("2026-13-01"), false);
  assert.equal(eventDate("2026-10-25"), "25 October 2026");
  const parsed = parseCalendar({ events: [event({ id: "b" }), event({ id: "earlier", date: "2026-10-24" }), event({ id: "a" }), event({ id: "invalid-date", date: "2026-02-31" }), event({ id: "private-name", name: "Sample event" })] });
  assert.deepEqual(parsed.map((item) => item.id), ["earlier", "a", "b"]);
  assert.equal(parseEvent({ event: event() }, "event-one").id, "event-one");
  assert.throws(() => parseEvent({ event: event() }, "different-id"), { code: "INVALID_RESPONSE" });
});
test("calendar query construction and transport allow only the published read contracts", () => {
  assert.equal(calendarPath({ month: "2026-11", limit: 5, upcoming: true }), "/api/v1/calendar?month=2026-11&limit=5&upcoming=true");
  assert.equal(calendarDetailPath("event-one"), "/api/v1/calendar/event-one");
  for (const value of [{ month: "2026-13" }, { limit: 0 }, { limit: 101 }, { limit: 1.5 }]) assert.throws(() => calendarPath(value));
  for (const path of ["/api/v1/homepage", "/api/v1/calendar", "/api/v1/calendar?limit=100&upcoming=false", "/api/v1/calendar/event-one", "/api/v1/news?limit=50"]) {
    assert.equal(allowedPath(path), true); assert.equal(allowedPath(path, true), false);
  }
  for (const path of ["/api/studio/calendar", "/api/v1/calendar?published=0", "/api/v1/calendar?month=2026-13", "/api/v1/calendar?limit=101", "/api/v1/calendar?limit=", "/api/v1/calendar?upcoming=yes", "/api/v1/calendar?month=2026-01&month=2026-02", "/api/v1/calendar/../private", "/api/v1/news?limit=51", "https://user@tngotv.com/api/v1/calendar", "/api\\v1\\calendar"]) assert.equal(allowedPath(path), false, path);
});
test("public Home/calendar reads omit identity fallback, never use Studio, and honor withdrawal", async () => {
  const calls = []; let withdrawn = false;
  const api = createTransport("https://tngotv.com", async () => null, async (url, options) => {
    calls.push(url.pathname); assert.equal(options.method, "GET"); assert.equal(options.headers.Authorization, undefined); assert.equal(options.cache, "no-store"); assert.equal(options.credentials, "omit");
    return Response.json(withdrawn ? { error: "EVENT_NOT_FOUND" } : { event: event() }, { status: withdrawn ? 404 : 200 });
  });
  const path = calendarDetailPath("event-one");
  assert.equal((await api.request(path, (value) => parseEvent(value, "event-one"), { signal: signal(), auth: "optional" })).id, "event-one");
  withdrawn = true;
  await assert.rejects(api.request(path, (value) => parseEvent(value, "event-one"), { signal: signal(), auth: "optional" }), { code: "NOT_FOUND" });
  assert.deepEqual(calls, [path, path]);
});
test("News uses returned Section and sub-category without treating Series as classification", () => {
  const [sport, fallback] = parseNews([{ slug: "one", headline: "Published article", section: "sport", series: "monday-muse", subCategory: "Competition" }, { slug: "two", headline: "Published article", section: "unknown", series: "sport", subCategory: null }]);
  assert.equal(sport.section, "sport"); assert.equal(sport.subCategory, "Competition");
  assert.equal(fallback.section, "feature"); assert.equal(fallback.subCategory, "");
});
test("refresh removes old public data before the response and a failed read stays unavailable", async () => {
  let release, call = 0;
  const store = createPublishedRead(async () => { call++; if (call === 1) return [event()]; return new Promise((_, reject) => { release = reject; }); });
  await store.refresh(); assert.equal(store.snapshot().data.length, 1);
  const pending = store.refresh(); assert.equal(store.snapshot().data, undefined);
  release(new Error("withdrawal or source failure")); await pending;
  assert.equal(store.snapshot().data, undefined); assert.ok(store.snapshot().error); assert.equal(call, 2);
});
test("focus changes and concurrent refreshes discard late withdrawn public records", async () => {
  const releases = [], signals = [];
  const store = createPublishedRead((signal) => { signals.push(signal); return new Promise((resolve) => releases.push(resolve)); });
  const old = store.refresh(); store.suspend(); assert.equal(signals[0].aborted, true);
  const current = store.refresh(); releases[1]([]); await current; releases[0]([event()]); await old;
  assert.deepEqual(store.snapshot().data, []);
  store.suspend(); assert.equal(store.snapshot().data, undefined);
});
