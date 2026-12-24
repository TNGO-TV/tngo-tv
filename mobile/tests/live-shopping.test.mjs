import test from "node:test";
import assert from "node:assert/strict";
import { nextChannel, parseChannel, parseShow, showPath } from "../src/live-shopping.ts";
import { allowedPath } from "../src/transport.ts";
import { soldInApp } from "../../lib/domain/live-shopping.ts";

const product = (over = {}) => ({
  id: "scope",
  name: "Scope",
  brand: "Optics",
  summary: "",
  image: null,
  imageAlt: "",
  priceMinor: 129900,
  currency: "USD",
  stock: 4,
  requiresFfl: false,
  inApp: true,
  href: "/shop/scope",
  ...over,
});
const show = (id, over = {}) => ({
  id,
  title: `Show ${id}`,
  host: "Dana",
  brand: "POF USA",
  startsAt: "2027-01-08T01:00:00.000Z",
  image: `/api/v1/live-shopping/shows/${id}/image?v=1`,
  products: [product()],
  currentProductId: "scope",
  messages: [],
  ...over,
});
const channel = (over = {}) => ({ live: null, schedule: [], past: [], films: [], ...over });

test("a price and a way to buy appear only when the site clears the product for the app", () => {
  for (const over of [
    { requiresFfl: true },
    { inApp: false },
    { inApp: undefined },
    { requiresFfl: undefined },
    { priceMinor: 0 },
    { href: "https://elsewhere.example/shop/scope" },
  ]) {
    const { live } = parseChannel(channel({ live: show("a", { products: [product(over)] }) }));
    assert.equal(live.products[0].name, "Scope");
    assert.equal(live.products[0].offer, null, JSON.stringify(over));
  }
  const { live } = parseChannel(channel({ live: show("a") }));
  assert.equal(live.products[0].offer.href, "/shop/scope");
});

test("a film's product is described without its price", () => {
  const { films } = parseChannel(
    channel({
      films: [
        {
          id: "film_1",
          title: "P415 Edge",
          brand: "POF USA",
          poster: "/a.webp",
          product: { summary: "5.56 NATO rifle.", priceMinor: 209500, href: "/brands/pof-usa" },
        },
      ],
    }),
  );
  assert.equal(films[0].about, "5.56 NATO rifle.");
  assert.doesNotMatch(JSON.stringify(films), /209500|\/brands\//);
});

test("guns, ammunition and the accessories the app stores name are not sold in the app", () => {
  const listing = (words, over = {}) =>
    soldInApp({ requiresFfl: false, adultSignature: false, words, ...over });
  for (const words of [
    ["Match .308, 20 rounds", null, "ammunition"],
    ["AR-15 magazine, 30 rounds"],
    ["Rifle", null, "firearms"],
    ["Stripped lower receiver"],
    ["Suppressor cover"],
  ])
    assert.equal(listing(words), false, words[0]);
  assert.equal(listing(["Scope"], { requiresFfl: true }), false);
  assert.equal(listing(["Box"], { adultSignature: true }), false);
  assert.equal(listing(["5-25x56 rifle scope", "First focal plane", "optics", "all"]), true);
  assert.equal(listing(["TNGO cap", null, null, "tngo-collabs"]), true);
});

test("the channel follows a show, and drops it when it ends though the shared copy still has it", async () => {
  const answers = {
    "/api/v1/live-shopping": channel({ live: show("a"), schedule: [show("b")] }),
    "/api/v1/live-shopping/shows/a": { live: show("a", { title: "Still on" }) },
  };
  const asked = [];
  const api = {
    request: async (path, validate) => {
      asked.push(path);
      return validate(answers[path]);
    },
  };
  const { signal } = new AbortController();
  const first = await nextChannel(api, undefined, signal);
  const second = await nextChannel(api, first, signal);
  assert.equal(second.live.title, "Still on");
  assert.equal(second.schedule.length, 1);
  answers["/api/v1/live-shopping/shows/a"] = { live: null, past: null };
  assert.equal((await nextChannel(api, second, signal)).live, null);
  assert.deepEqual(asked, [
    "/api/v1/live-shopping",
    "/api/v1/live-shopping/shows/a",
    "/api/v1/live-shopping/shows/a",
    "/api/v1/live-shopping",
  ]);
});

test("a show that is neither on air nor recorded is not found", () => {
  assert.throws(() => parseShow({ live: null, past: null }), { code: "NOT_FOUND" });
  assert.equal(parseShow({ live: null, past: { ...show("a"), productCount: 1 } }).past.id, "a");
});

test("the app reaches only the channel, its shows and their chat", () => {
  assert.equal(allowedPath("/api/v1/live-shopping"), true);
  assert.equal(allowedPath(showPath("a", "/playback")), true);
  assert.equal(allowedPath(showPath("a", "/messages"), true), true);
  assert.equal(allowedPath(showPath("a", "/messages/m1/report"), true), true);
  assert.equal(allowedPath(showPath("a"), true), false);
  assert.equal(allowedPath("/api/v1/live-shopping-other"), false);
  assert.throws(() => showPath("../a"));
});
