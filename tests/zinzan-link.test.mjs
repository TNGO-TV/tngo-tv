import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { calls as logged } from "./support/log-stub.mjs";

// Zin.Zan channel link (Stage 2a): Brand Studio's server calls Tank's service doors. Offline: Tank is a
// recorded double; nothing here reaches a network. Values below are generated for the test only.
const TOKEN = "service-" + crypto.randomUUID();
const TANK = "https://tank.example";
const CODE = crypto.randomUUID() + "." + "a".repeat(24);
const FOUNDING = { id: "channel_manufacturer_founding", slug: "founding-brand" };
const OTHER = { id: "channel_manufacturer_other", slug: "other-brand" };

const link = await load("lib/server/zinzan/zinzan-link.ts");
const settings = { tankOrigin: TANK, serviceToken: TOKEN };

function tank(responses) {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    if (typeof next === "function") return next();
    return new Response(next.body === undefined ? null : JSON.stringify(next.body), {
      status: next.status,
    });
  };
  return { calls, fetcher };
}

test("settings need an HTTPS origin and a service token; anything else keeps the link off", () => {
  assert.deepEqual(
    link.zinzanLinkSettings({ ZINZAN_TANK_URL: TANK, ZINZAN_TNGO_SERVICE_TOKEN: TOKEN }),
    settings,
  );
  assert.deepEqual(
    link.zinzanLinkSettings({ ZINZAN_TANK_URL: TANK + "/", ZINZAN_TNGO_SERVICE_TOKEN: TOKEN }),
    settings,
  );
  for (const value of [
    {},
    { ZINZAN_TANK_URL: TANK },
    { ZINZAN_TNGO_SERVICE_TOKEN: TOKEN },
    { ZINZAN_TANK_URL: "http://tank.example", ZINZAN_TNGO_SERVICE_TOKEN: TOKEN },
    { ZINZAN_TANK_URL: "https://user:pass@tank.example", ZINZAN_TNGO_SERVICE_TOKEN: TOKEN },
    { ZINZAN_TANK_URL: TANK + "/v1", ZINZAN_TNGO_SERVICE_TOKEN: TOKEN },
    { ZINZAN_TANK_URL: TANK + "?a=1", ZINZAN_TNGO_SERVICE_TOKEN: TOKEN },
    { ZINZAN_TANK_URL: TANK, ZINZAN_TNGO_SERVICE_TOKEN: "" },
    { ZINZAN_TANK_URL: TANK, ZINZAN_TNGO_SERVICE_TOKEN: "a\r\nInjected: 1" },
    { ZINZAN_TANK_URL: "not a url", ZINZAN_TNGO_SERVICE_TOKEN: TOKEN },
  ])
    assert.equal(link.zinzanLinkSettings(value), null, JSON.stringify(Object.keys(value)));
});

test("founding brands only, until one setting is exactly true", () => {
  const founding = new Set([FOUNDING.id]);
  assert.equal(link.zinzanOpenFor(FOUNDING, founding, undefined), true);
  assert.equal(link.zinzanOpenFor(OTHER, founding, undefined), false);
  for (const value of ["", "1", "TRUE", "True", " true", "yes", true])
    assert.equal(link.zinzanOpenFor(OTHER, founding, value), false, String(value));
  assert.equal(link.zinzanOpenFor(OTHER, founding, "true"), true);
});

test("link sends the code to Tank's bind door with the service token and no personal details", async () => {
  const at = new Date("2026-11-30T21:00:00.000Z");
  const { calls, fetcher } = tank([
    {
      status: 200,
      body: {
        tenant_id: "t",
        binding: { binding_id: "b-1", channel_id: FOUNDING.id, slug: FOUNDING.slug },
      },
    },
  ]);
  const result = await link.linkZinzan(
    settings,
    FOUNDING,
    { linkCode: CODE, approvedBy: "user_1", approvedAt: at },
    fetcher,
  );
  assert.deepEqual(result, { state: "linked", bindingId: "b-1", slug: FOUNDING.slug });
  assert.equal(calls.length, 1);
  const [{ url, init, body }] = calls;
  assert.equal(url, TANK + "/v1/services/tngo/zinzan/bind");
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "error");
  assert.equal(init.headers.Authorization, "Bearer " + TOKEN);
  assert.ok(init.signal instanceof AbortSignal);
  assert.deepEqual(body, {
    link_code: CODE,
    channel_id: FOUNDING.id,
    channel_slug: FOUNDING.slug,
    approved_by: "user_1",
    approved_at: at.toISOString(),
  });
  assert.ok(!JSON.stringify(result).includes(TOKEN));
});

test("a malformed code never reaches Tank; Tank's refusals map to states", async () => {
  const at = new Date();
  for (const code of ["", "abc", CODE + "x", CODE.toUpperCase(), CODE.replace(".", ":")]) {
    const { calls, fetcher } = tank([]);
    assert.deepEqual(
      await link.linkZinzan(
        settings,
        FOUNDING,
        { linkCode: code, approvedBy: "u", approvedAt: at },
        fetcher,
      ),
      {
        state: "refused",
      },
    );
    assert.equal(calls.length, 0);
  }
  const cases = [
    [{ status: 403 }, "refused"],
    [{ status: 409 }, "conflict"],
    [{ status: 422 }, "unavailable"],
    [{ status: 503 }, "unavailable"],
    [new TypeError("network"), "unavailable"],
    [() => new Response("not json", { status: 200 }), "unavailable"],
    [
      {
        status: 200,
        body: { binding: { binding_id: "b", channel_id: OTHER.id, slug: OTHER.slug } },
      },
      "unavailable",
    ],
    [
      {
        status: 200,
        body: { binding: { binding_id: "", channel_id: FOUNDING.id, slug: FOUNDING.slug } },
      },
      "unavailable",
    ],
    [
      {
        status: 200,
        body: { binding: { binding_id: "b", channel_id: FOUNDING.id, slug: "Bad Slug" } },
      },
      "unavailable",
    ],
  ];
  for (const [reply, state] of cases) {
    const { fetcher } = tank([reply]);
    const result = await link.linkZinzan(
      settings,
      FOUNDING,
      { linkCode: CODE, approvedBy: "u", approvedAt: at },
      fetcher,
    );
    assert.equal(
      result.state,
      state,
      JSON.stringify(reply instanceof Error ? reply.message : reply),
    );
  }
  const { calls, fetcher } = tank([]);
  assert.equal(
    (
      await link.linkZinzan(
        settings,
        FOUNDING,
        { linkCode: CODE, approvedBy: "", approvedAt: at },
        fetcher,
      )
    ).state,
    "unavailable",
  );
  assert.equal(calls.length, 0);
});

test("read and unlink use Tank's binding; unlinking twice releases once", async () => {
  const at = new Date("2026-11-30T22:00:00.000Z");
  const bound = {
    status: 200,
    body: {
      binding: {
        binding_id: "b-2",
        channel_id: FOUNDING.id,
        slug: FOUNDING.slug,
        approved_at: "x",
      },
    },
  };
  let double = tank([bound]);
  assert.deepEqual(await link.readZinzanLink(settings, FOUNDING, double.fetcher), {
    state: "linked",
    bindingId: "b-2",
    slug: FOUNDING.slug,
  });
  assert.deepEqual(double.calls[0].body, { channel_id: FOUNDING.id });
  assert.equal(double.calls[0].url, TANK + "/v1/services/tngo/zinzan/binding");

  double = tank([bound, { status: 200, body: { state_key: "tngo.unbound" } }]);
  assert.deepEqual(
    await link.unlinkZinzan(
      settings,
      FOUNDING,
      { approvedBy: "user_1", approvedAt: at },
      double.fetcher,
    ),
    {
      state: "unlinked",
      released: true,
    },
  );
  assert.equal(double.calls[1].url, TANK + "/v1/services/tngo/zinzan/unbind");
  assert.deepEqual(double.calls[1].body, {
    binding_id: "b-2",
    channel_id: FOUNDING.id,
    approved_by: "user_1",
    approved_at: at.toISOString(),
  });

  double = tank([{ status: 200, body: { binding: null } }]);
  assert.deepEqual(
    await link.unlinkZinzan(
      settings,
      FOUNDING,
      { approvedBy: "user_1", approvedAt: at },
      double.fetcher,
    ),
    {
      state: "unlinked",
    },
  );
  assert.equal(double.calls.length, 1, "no unbind call when nothing is bound");

  double = tank([bound, { status: 409 }]);
  assert.equal(
    (
      await link.unlinkZinzan(
        settings,
        FOUNDING,
        { approvedBy: "u", approvedAt: at },
        double.fetcher,
      )
    ).state,
    "conflict",
  );
  double = tank([{ status: 503 }]);
  assert.equal(
    (await link.readZinzanLink(settings, FOUNDING, double.fetcher)).state,
    "unavailable",
  );
});

async function route({
  open,
  configured = true,
  user = "user_1",
  principalChannel = FOUNDING,
  role = "brand_admin",
  responses = [],
} = {}) {
  const audits = [];
  logged.length = 0;
  const double = tank(responses);
  const env = configured ? { ZINZAN_TANK_URL: TANK, ZINZAN_TNGO_SERVICE_TOKEN: TOKEN } : {};
  if (open !== undefined) env.ZINZAN_OPEN_TO_ALL_CHANNELS = open;
  const handlers = await load("app/api/brand-studio/channels/[slug]/zinzan/link/route.ts", {
    env,
    launchManufacturerChannels: [{ id: FOUNDING.id, slug: FOUNDING.slug }],
    requireBrandChannel: async (_request, slug, minimum, options) => ({
      principal: { actor: "admin@brand.example" },
      channel: { ...principalChannel, role, minimum, options, requested: slug },
      response: null,
    }),
    readBoundedJson: async (request) => JSON.parse(await request.text()),
    brandStudioError: () => new Response(null, { status: 500 }),
    writeChannelAudit: async (input) => audits.push(input),
    actorUserId: () => user,
    linkZinzan: (s, c, i) => link.linkZinzan(s, c, i, double.fetcher),
    readZinzanLink: (s, c) => link.readZinzanLink(s, c, double.fetcher),
    unlinkZinzan: (s, c, i) => link.unlinkZinzan(s, c, i, double.fetcher),
    zinzanLinkSettings: link.zinzanLinkSettings,
    zinzanOpenFor: link.zinzanOpenFor,
  });
  const events = () => logged.map((entry) => [entry.method, entry.scope, entry.context?.status]);
  return { module: handlers, audits, events, calls: double.calls };
}

const params = (slug) => ({ params: Promise.resolve({ slug }) });
const post = (body) =>
  new Request("https://tngo.tv/api/brand-studio/channels/x/zinzan/link", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://tngo.tv" },
    body: JSON.stringify(body),
  });

test("the route answers states only, hides Zin.Zan from other channels and audits real changes", async () => {
  // Another brand's channel: not found, and Tank is never called.
  let world = await route({ principalChannel: OTHER });
  for (const call of [
    () => world.module.GET(new Request("https://tngo.tv/x"), params(OTHER.slug)),
    () => world.module.POST(post({ linkCode: CODE }), params(OTHER.slug)),
    () =>
      world.module.DELETE(
        new Request("https://tngo.tv/x", { method: "DELETE" }),
        params(OTHER.slug),
      ),
  ]) {
    const response = await call();
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { state: "not_found" });
  }
  assert.equal(world.calls.length, 0);

  // Opened to all by the one setting: the same channel is served.
  world = await route({
    principalChannel: OTHER,
    open: "true",
    responses: [{ status: 200, body: { binding: null } }],
  });
  assert.deepEqual(
    await (await world.module.GET(new Request("https://tngo.tv/x"), params(OTHER.slug))).json(),
    { state: "unlinked" },
  );

  // Settings unset: unavailable, nothing sent.
  world = await route({ configured: false });
  let response = await world.module.POST(post({ linkCode: CODE }), params(FOUNDING.slug));
  assert.equal(response.status, 503);
  assert.equal(world.calls.length, 0);

  // A founding brand's admin links: one bind call, one audit row, no token or binding id in the answer.
  world = await route({
    responses: [
      {
        status: 200,
        body: { binding: { binding_id: "b-9", channel_id: FOUNDING.id, slug: FOUNDING.slug } },
      },
    ],
  });
  response = await world.module.POST(post({ linkCode: CODE }), params(FOUNDING.slug));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), { state: "linked", slug: FOUNDING.slug });
  assert.ok(!text.includes(TOKEN) && !text.includes("b-9"));
  assert.equal(world.audits.length, 1);
  assert.equal(world.audits[0].action, "zinzan.channel_linked");
  assert.equal(world.audits[0].entityId, "b-9");
  assert.equal(
    world.calls[0].body.approved_by,
    "user_1",
    "Tank receives the account id, never the email",
  );

  // A refused code: 403, no audit, one log event with the status.
  world = await route({ responses: [{ status: 403 }] });
  response = await world.module.POST(post({ linkCode: CODE }), params(FOUNDING.slug));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { state: "refused" });
  assert.equal(world.audits.length, 0);
  assert.deepEqual(world.events(), [["logEvent", "zinzan.link", 403]]);

  // Unlink: read then release, one audit; again with nothing bound: no release and no audit.
  world = await route({
    responses: [
      {
        status: 200,
        body: { binding: { binding_id: "b-9", channel_id: FOUNDING.id, slug: FOUNDING.slug } },
      },
      { status: 200, body: {} },
      { status: 200, body: { binding: null } },
    ],
  });
  const remove = () =>
    world.module.DELETE(
      new Request("https://tngo.tv/x", { method: "DELETE" }),
      params(FOUNDING.slug),
    );
  assert.deepEqual(await (await remove()).json(), { state: "unlinked" });
  assert.deepEqual(await (await remove()).json(), { state: "unlinked" });
  assert.equal(world.calls.length, 3);
  assert.deepEqual(
    world.audits.map((a) => a.action),
    ["zinzan.channel_unlinked"],
  );

  // Writes require an admin role and the same origin.
  world = await route({ responses: [{ status: 200, body: { binding: null } }] });
  await world.module.GET(new Request("https://tngo.tv/x"), params(FOUNDING.slug));
  const seen = [];
  const recording = await load("app/api/brand-studio/channels/[slug]/zinzan/link/route.ts", {
    env: {},
    launchManufacturerChannels: [],
    requireBrandChannel: async (_r, _s, minimum, options) => {
      seen.push([minimum, options?.sameOrigin === true]);
      return { response: new Response(null, { status: 403 }) };
    },
    readBoundedJson: async () => ({}),
    brandStudioError: () => new Response(null, { status: 500 }),
    writeChannelAudit: async () => {},
    actorUserId: () => "",
    linkZinzan: link.linkZinzan,
    readZinzanLink: link.readZinzanLink,
    unlinkZinzan: link.unlinkZinzan,
    zinzanLinkSettings: link.zinzanLinkSettings,
    zinzanOpenFor: link.zinzanOpenFor,
  });
  await recording.GET(new Request("https://tngo.tv/x"), params("a"));
  await recording.POST(post({}), params("a"));
  await recording.DELETE(new Request("https://tngo.tv/x", { method: "DELETE" }), params("a"));
  assert.deepEqual(seen, [
    ["brand_viewer", false],
    ["brand_admin", true],
    ["brand_admin", true],
  ]);
});

test("the Studio tab reads and sends states only, and is offered only where the server serves it", async () => {
  const client = await load("app/brand-studio/zinzan/zinzan-link-client.ts");
  const seen = [];
  const reply = (status, body) => async (url, init) => {
    seen.push({ url, init });
    return typeof body === "string"
      ? new Response(body, { status })
      : Response.json(body, { status });
  };
  assert.equal(
    client.zinzanLinkPath("pof usa/x"),
    "/api/brand-studio/channels/pof%20usa%2Fx/zinzan/link",
  );
  assert.equal(
    await client.readZinzanTab("pof-usa", reply(200, { state: "linked", slug: "pof-usa" })),
    "linked",
  );
  assert.equal(seen[0].init.cache, "no-store");
  assert.equal(
    await client.readZinzanTab("pof-usa", reply(404, { state: "not_found" })),
    "not_found",
  );
  assert.equal(
    await client.readZinzanTab("pof-usa", reply(200, { state: "made-up" })),
    "unavailable",
  );
  assert.equal(await client.readZinzanTab("pof-usa", reply(502, "<html>")), "unavailable");
  assert.equal(
    await client.readZinzanTab("pof-usa", async () => {
      throw new TypeError("offline");
    }),
    "unavailable",
  );
  seen.length = 0;
  assert.equal(
    await client.sendZinzanLink("pof-usa", "  " + CODE + "\n", reply(403, { state: "refused" })),
    "refused",
  );
  assert.equal(seen[0].init.method, "POST");
  assert.deepEqual(JSON.parse(seen[0].init.body), { linkCode: CODE });
  assert.equal(
    await client.sendZinzanUnlink("pof-usa", reply(200, { state: "unlinked" })),
    "unlinked",
  );
  assert.equal(seen[1].init.method, "DELETE");
  assert.equal(
    client.zinzanTabOffered(null),
    false,
    "nothing is offered before the answer arrives",
  );
  assert.equal(client.zinzanTabOffered("not_found"), false);
  for (const state of ["linked", "unlinked", "refused", "conflict", "unavailable"])
    assert.equal(client.zinzanTabOffered(state), true);
});
