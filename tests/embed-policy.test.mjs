import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function load(relative) {
  const source = (await readFile(new URL(relative, import.meta.url), "utf8")).replace(
    'import { env } from "cloudflare:workers";',
    "export const env = {};",
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}
const { embedClient, embedFollowUp } = await load("../lib/server/embed-client.ts");
const { confirmedMoments, env } = await load("../lib/server/zinzan-timeline.ts");
const client = {
  channelId: "channel",
  origin: "https://client.example",
  storeOrigin: "https://store.example",
  zinzanKeySetting: "ZINZAN_CLIENT_KEY",
};
const registry = JSON.stringify({ first: { ...client, origins: [client.origin] } });
const headers = { referer: client.origin + "/watch", "sec-fetch-dest": "iframe" };

test("embed authorization requires the configured key and the iframe's exact HTTPS referrer origin", () => {
  assert.deepEqual(embedClient(registry, "first", new Headers(headers)), client);
  for (const changes of [
    { referer: "" },
    { referer: "http://client.example" },
    { referer: "https://client.example:8443" },
    { referer: "https://client.example.other.example" },
    { "sec-fetch-dest": "document" },
    { origin: "https://other.example" },
  ]) {
    assert.equal(embedClient(registry, "first", new Headers({ ...headers, ...changes })), null);
  }
  for (const key of ["unknown", "constructor", "__proto__"]) {
    assert.equal(embedClient(registry, key, new Headers(headers)), null);
  }
});

test("the player's own RSC request is allowed only from that same embed document", () => {
  const own = "https://tngo.tv/embed/first/film";
  const follow = (changes = {}, url = own + ".rsc?_rsc=") =>
    embedFollowUp(
      registry,
      "first",
      "film",
      new Request(url, {
        headers: {
          referer: own,
          "sec-fetch-site": "same-origin",
          "sec-fetch-dest": "empty",
          ...changes,
        },
      }),
    );
  assert.deepEqual(follow(), client);
  for (const changes of [
    { referer: "https://tngo.tv/embed/first/other" },
    { referer: "https://tngo.tv/watch" },
    { referer: "https://client.example/embed/first/film" },
    { referer: "" },
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-dest": "iframe" },
  ]) {
    assert.equal(follow(changes), null);
  }
  assert.equal(
    embedFollowUp(
      registry,
      "unknown",
      "film",
      new Request(own + ".rsc", {
        headers: {
          referer: "https://tngo.tv/embed/unknown/film",
          "sec-fetch-site": "same-origin",
          "sec-fetch-dest": "empty",
        },
      }),
    ),
    null,
  );
});

test("shopping contacts the configured endpoint only for literal true and a provisioned store", async (t) => {
  Object.assign(env, {
    ZINZAN_TIMELINE_URL: "https://timeline.example",
    ZINZAN_CLIENT_KEY: "ZINZAN_CLIENT_KEY",
  });
  const calls = t.mock.method(globalThis, "fetch", () => Response.json({}));
  for (const flag of [undefined, "", "TRUE", "True", " true", true, "false"]) {
    env.TNGO_ZINZAN_ENABLED = flag;
    assert.deepEqual(await confirmedMoments("film", client), []);
  }
  env.TNGO_ZINZAN_ENABLED = "true";
  assert.deepEqual(
    await confirmedMoments("film", { ...client, zinzanKeySetting: "ZINZAN_MISSING_KEY" }),
    [],
  );
  assert.equal(calls.mock.callCount(), 0);
});

test("timeline rejects foreign video, malformed intervals and off-store cart destinations", async (t) => {
  Object.assign(env, {
    TNGO_ZINZAN_ENABLED: "true",
    ZINZAN_TIMELINE_URL: "https://timeline.example",
    ZINZAN_CLIENT_KEY: "ZINZAN_CLIENT_KEY",
  });
  const moment = {
    id: "tripod",
    start_ms: 12000,
    end_ms: 18000,
    add_to_cart_url: client.storeOrigin + "/rig/cart/CT-01",
    product: {
      sku: "CT-01",
      name: "COMPACT TRIPOD",
      price: { amount: "120.00", currency: "USD" },
      delivery: "2–3 business days",
      image_url: null,
      detail_url: null,
    },
  };
  const body = { video_id: "another-film", version: "1", moments: [moment] };
  t.mock.method(globalThis, "fetch", (url, init) => {
    assert.equal(url.href, "https://timeline.example/v1/zinzan/timeline?video=film");
    assert.equal(init.redirect, "manual");
    assert.equal(init.headers.Origin, client.origin);
    return Response.json(body);
  });
  assert.deepEqual(await confirmedMoments("film", client), []);
  body.video_id = "film";
  body.moments.push(
    null,
    moment,
    { ...moment, id: "foreign", add_to_cart_url: "https://other.example/cart" },
    { ...moment, id: "bad-time", end_ms: moment.start_ms },
    { ...moment, id: "bad-price", product: {} },
  );
  assert.deepEqual(await confirmedMoments("film", client), [moment]);
});

test("the skin shows a client's name and logo only from TNGO's own client logo folder", () => {
  const withLogo = (logo, name = "Custom Nation") =>
    embedClient(
      JSON.stringify({ first: { ...client, origins: [client.origin], name, logo } }),
      "first",
      new Headers(headers),
    );
  assert.deepEqual(withLogo("/branding/clients/custom-nation.webp"), {
    ...client,
    name: "Custom Nation",
    logo: "/branding/clients/custom-nation.webp",
  });
  for (const logo of [
    "https://evil.example/logo.png",
    "//evil.example/logo.png",
    "/branding/clients/../secret.png",
    "/branding/clients/logo.js",
    "javascript:alert(1)",
  ]) {
    assert.equal(withLogo(logo).logo, undefined);
  }
  assert.equal(withLogo("/branding/clients/x.png", "  ").name, undefined);
});
