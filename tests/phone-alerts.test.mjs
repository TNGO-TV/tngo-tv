import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { socialFixture } from "./helpers/social-fixture.mjs";

const pkcs8 = { type: "pkcs8", format: "pem" };
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
const apple = generateKeyPairSync("ec", { namedCurve: "P-256" });
const all = {
  TNGO_ALERTS_ANDROID_ACCOUNT: JSON.stringify({
    project_id: "fixture-project",
    client_email: "alerts@fixture.invalid",
    private_key: google.privateKey.export(pkcs8),
  }),
  TNGO_ALERTS_IOS_KEY: apple.privateKey.export(pkcs8),
  TNGO_ALERTS_IOS_KEY_ID: "KEY0000001",
  TNGO_ALERTS_IOS_TEAM_ID: "TEAM000001",
};
const iphone = "ab".repeat(32);
const android = "fixture:" + "A_b-9".repeat(20);

async function setup(env, reply = () => Response.json({})) {
  const f = await socialFixture();
  f.raw.exec(await readFile(new URL("../drizzle/0251_phone_alerts.sql", import.meta.url), "utf8"));
  const sent = [],
    waiting = [];
  const service = await load("lib/server/alerts.ts", {
    ...f.domain,
    env,
    getD1: () => f.db,
    waitUntil: (work) => waiting.push(work),
    fetch: async (url, init) => {
      sent.push({ url: String(url), ...init });
      return String(url).includes("oauth2")
        ? Response.json({ access_token: "fixture-access" })
        : reply(String(url));
    },
  });
  const social = await load("lib/server/social.ts", {
    ...f.domain,
    getD1: () => f.db,
    sendAlert: service.sendAlert,
  });
  const phones = () =>
    f.raw.prepare("SELECT profile_id,platform,token FROM alert_phones ORDER BY platform").all();
  return { ...f, alerts: service, social, sent, waiting, phones };
}
const claims = (jwt) => {
  const [head, body, signature] = jwt.split(".");
  return {
    head: JSON.parse(Buffer.from(head, "base64url")),
    body: JSON.parse(Buffer.from(body, "base64url")),
    signed: Buffer.from(`${head}.${body}`),
    signature: Buffer.from(signature, "base64url"),
  };
};

test("a follow reaches the member's phones with a real signature and nobody's name", async () => {
  const f = await setup(all);
  try {
    const [a, b] = f.profiles.map((profile) => profile.id);
    await f.alerts.addAlertPhone(a, { platform: "ios", token: iphone });
    await f.alerts.addAlertPhone(a, { platform: "android", token: android });
    await f.social.followProfile(b, a, true);
    await Promise.all(f.waiting);
    const to = (host) => f.sent.find((call) => call.url.includes(host));
    const ios = to("api.push.apple.com");
    assert.equal(ios.url, `https://api.push.apple.com/3/device/${iphone}`);
    assert.equal(ios.headers["apns-topic"], "tv.tngo.app");
    assert.equal(JSON.parse(ios.body).aps.alert.body, "You have a new follower.");
    const pass = claims(ios.headers.authorization.replace("bearer ", ""));
    assert.deepEqual([pass.head.kid, pass.body.iss], ["KEY0000001", "TEAM000001"]);
    assert.ok(
      verify(
        "sha256",
        pass.signed,
        { key: apple.publicKey, dsaEncoding: "ieee-p1363" },
        pass.signature,
      ),
    );
    const request = claims(to("oauth2").body.get("assertion"));
    assert.ok(verify("sha256", request.signed, google.publicKey, request.signature));
    const message = JSON.parse(to("fcm.googleapis.com").body).message;
    assert.deepEqual(
      [message.token, message.notification.body],
      [android, "You have a new follower."],
    );
    assert.ok(f.sent.every((call) => !String(call.body).includes(b)));
  } finally {
    f.raw.close();
  }
});

test("with no keys nothing is stored or sent, and the inbox still works", async () => {
  const f = await setup({});
  try {
    const [a, b] = f.profiles.map((profile) => profile.id);
    assert.deepEqual(f.alerts.alertPlatforms(), { android: false, ios: false });
    await assert.rejects(
      f.alerts.addAlertPhone(a, { platform: "ios", token: iphone }),
      (error) => error.code === "ALERTS_OFF",
    );
    await f.social.followProfile(b, a, true);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM social_notifications").get().n, 1);
    assert.deepEqual([f.phones(), f.sent, f.waiting], [[], [], []]);
  } finally {
    f.raw.close();
  }
});

test("a member who switched a kind off gets no alert for it", async () => {
  const f = await setup(all);
  try {
    const [a, b] = f.profiles.map((profile) => profile.id);
    f.raw
      .prepare("UPDATE social_profiles SET settings_json=? WHERE id=?")
      .run('{"notifications":{"follow":false}}', a);
    await f.alerts.addAlertPhone(a, { platform: "ios", token: iphone });
    await f.social.followProfile(b, a, true);
    assert.deepEqual([f.waiting, f.sent], [[], []]);
  } finally {
    f.raw.close();
  }
});

test("a phone follows its latest member, can be switched off, and leaves with the account", async () => {
  const f = await setup(all);
  try {
    const [a, b] = f.profiles.map((profile) => profile.id);
    await f.alerts.addAlertPhone(a, { platform: "ios", token: iphone });
    await f.alerts.addAlertPhone(b, { platform: "ios", token: iphone });
    assert.deepEqual(
      f.phones().map((phone) => phone.profile_id),
      [b],
    );
    await f.alerts.removeAlertPhone({ token: iphone });
    assert.equal(f.phones().length, 0);
    for (let n = 0; n < 7; n++)
      await f.alerts.addAlertPhone(a, { platform: "ios", token: String(n).repeat(64) });
    assert.equal(f.phones().length, 5);
    f.raw.prepare("DELETE FROM social_profiles WHERE id=?").run(a);
    assert.equal(f.phones().length, 0);
    for (const bad of [undefined, "", "../secret", "x".repeat(5000)])
      await assert.rejects(
        f.alerts.addAlertPhone(b, { platform: "ios", token: bad }),
        (error) => error.code === "INVALID_TOKEN",
      );
  } finally {
    f.raw.close();
  }
});

test("a removed app is forgotten, and a failing service never breaks the action", async () => {
  for (const [status, left] of [
    [410, 0],
    [500, 1],
  ]) {
    const f = await setup(all, () => new Response(null, { status }));
    try {
      const [a, b] = f.profiles.map((profile) => profile.id);
      await f.alerts.addAlertPhone(a, { platform: "ios", token: iphone });
      await f.social.followProfile(b, a, true);
      await Promise.all(f.waiting);
      assert.equal(f.phones().length, left);
      assert.equal(f.sent.length, 1);
      assert.equal(f.raw.prepare("SELECT count(*) n FROM social_follows").get().n, 1);
    } finally {
      f.raw.close();
    }
  }
});

test("a chat alert says only that there is a message, opens the chats, and replaces the last", async () => {
  const f = await setup(all);
  try {
    const [a] = f.profiles.map((profile) => profile.id);
    await f.alerts.addAlertPhone(a, { platform: "ios", token: iphone });
    await f.alerts.addAlertPhone(a, { platform: "android", token: android });
    f.alerts.sendAlert(a, "message");
    await Promise.all(f.waiting);
    const to = (host) => f.sent.find((call) => call.url.includes(host));
    const ios = to("api.push.apple.com");
    assert.equal(ios.headers["apns-collapse-id"], "message");
    assert.deepEqual(JSON.parse(ios.body), {
      aps: { alert: { title: "TNGO", body: "You have a new message." }, sound: "default" },
      body: { kind: "message" },
    });
    assert.deepEqual(JSON.parse(to("fcm.googleapis.com").body).message, {
      token: android,
      notification: { title: "TNGO", body: "You have a new message." },
      data: { body: '{"kind":"message"}' },
      android: {
        collapse_key: "message",
        notification: { channel_id: "social", tag: "message" },
      },
    });
    f.sent.length = f.waiting.length = 0;
    f.raw
      .prepare("UPDATE social_profiles SET settings_json=? WHERE id=?")
      .run('{"notifications":{"message":false}}', a);
    f.alerts.sendAlert(a, "message");
    await Promise.all(f.waiting);
    assert.deepEqual(f.sent, []);
  } finally {
    f.raw.close();
  }
});
