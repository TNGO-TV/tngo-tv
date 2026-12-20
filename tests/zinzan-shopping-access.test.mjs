import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("a timeline read and cart add check the published film without signing another stream", async (t) => {
  const operations = [];
  const member = "member-hash";
  let ready = true;
  let playable = true;
  const signs = t.mock.fn(() => {
    throw new Error("Unexpected playback signature");
  });
  const media = {
    assetId: "asset",
    videoProvider: "mux",
    providerAssetId: "asset",
    channelId: "channel",
    channelSlug: "brand",
  };
  const { POST } = await load("app/api/v1/official-channel-media/[itemId]/shopping/route.ts", {
    env: { ZINZAN_SHOPPER_ORIGIN: "https://store.invalid" },
    requireViewer: async () => ({ principal: { accountUserId: "member@example.test" } }),
    socialJson: (request) => request.json(),
    zinzanLinkSettings: () => ({ tankOrigin: "https://tank.invalid", serviceToken: "fixture" }),
    getD1: () => ({}),
    findPlayableOfficialFilm: async (id) => (id === "film" && playable ? media : null),
    muxPlaybackConfigured: () => true,
    muxPlaybackIdFor: async () => (ready ? "ready-playback" : null),
    playback: signs,
    issueMuxPlayback: signs,
    createStreamPlaybackToken: signs,
    sha256Hex: async () => member,
    readZinzanLink: async () => ({ state: "linked", bindingId: "binding" }),
    fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.startsWith("https://tank.invalid/"))
        return Response.json({
          ...body,
          authority: "proof",
          tenant_id: "tenant",
          member_id: member,
        });
      operations.push(body.grant.operation);
      return Response.json({});
    },
  });
  const call = (body) =>
    POST(
      new Request("https://tngo.test/shopping", {
        method: "POST",
        headers: { "Idempotency-Key": "cart-add" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ itemId: "film" }) },
    );
  assert.equal((await call({ operation: "timeline.read" })).status, 200);
  assert.equal((await call({ operation: "cart.add", product_id: "fragrance" })).status, 200);
  ready = false;
  assert.equal((await call({ operation: "timeline.read" })).status, 503);
  playable = false;
  assert.equal((await call({ operation: "cart.add", product_id: "fragrance" })).status, 404);
  assert.deepEqual(operations, ["timeline.read", "cart.add"]);
  assert.equal(signs.mock.callCount(), 0);
});
