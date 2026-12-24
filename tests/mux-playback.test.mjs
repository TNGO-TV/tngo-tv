// Mux signed playback: a short-lived RS256 token from the Worker-held signing key,
// scoped to one playback id, and only for assets recorded as ready and signed.
import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { load } from "./helpers/studios-fixture.mjs";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pkcs8 = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
const env = { MUX_SIGNING_KEY_ID: "SigningKey0123456789", MUX_SIGNING_PRIVATE_KEY: pkcs8 };
const mux = await load("lib/server/mux-playback.ts", { env });
const playbackId = "PlaybackAbc0123456789xyz";

const decode = (part) => JSON.parse(Buffer.from(part, "base64url").toString());

test("the token is RS256, scoped to the playback id, and expires in two hours", async () => {
  const now = Date.UTC(2026, 9, 11, 12);
  const token = await mux.signMuxPlaybackToken(playbackId, mux.muxSigningKey(), "v", now);
  const [header, payload, signature] = token.split(".");
  assert.deepEqual(decode(header), { alg: "RS256", typ: "JWT", kid: env.MUX_SIGNING_KEY_ID });
  assert.deepEqual(decode(payload), {
    sub: playbackId,
    aud: "v",
    exp: now / 1000 + 7200,
    kid: env.MUX_SIGNING_KEY_ID,
  });
  const verify = createVerify("RSA-SHA256");
  verify.update(`${header}.${payload}`);
  assert.equal(
    verify.verify(publicKey, Buffer.from(signature, "base64url")),
    true,
    "Mux can verify it with the public key",
  );
});

test("the manifest URL is a stream.mux.com HLS address carrying the token", async () => {
  const url = mux.muxSignedHlsUrl(playbackId, "a.b.c");
  assert.equal(url, `https://stream.mux.com/${playbackId}.m3u8?token=a.b.c`);
  assert.equal(mux.isMuxManifestUrl(url), true);
  assert.equal(mux.isMuxManifestUrl("https://evil.example/x.m3u8"), false);
  assert.throws(() => mux.muxSignedHlsUrl("../x", "t"), /MUX_PLAYBACK_ID_INVALID/);
});

test("signed thumbnails carry the chosen still time and width in the signed claims", async () => {
  const token = await mux.signMuxPlaybackToken(
    playbackId,
    mux.muxSigningKey(),
    "t",
    Date.UTC(2026, 9, 23),
    { width: 2560, time: 1 },
  );
  const [header, payload, signature] = token.split(".");
  const claims = decode(payload);
  assert.equal(claims.aud, "t");
  assert.equal(claims.width, 2560);
  assert.equal(claims.time, 1);
  assert.equal(claims.fit_mode, "preserve");
  const verify = createVerify("RSA-SHA256");
  verify.update(`${header}.${payload}`);
  assert.equal(verify.verify(publicKey, Buffer.from(signature, "base64url")), true);
});

test("playback is issued only for a ready, signed Mux record", async () => {
  const rows = { asset_ready: { playbackId }, asset_bad: { playbackId: "x" } };
  const db = {
    prepare: (sql) => ({
      bind: (id) => ({
        first: async () => {
          assert.match(sql, /status = 'ready' AND playback_policy = 'signed'/);
          return rows[id] ?? null;
        },
      }),
    }),
  };
  const url = await mux.issueMuxPlayback(db, "asset_ready");
  assert.ok(url.startsWith(`https://stream.mux.com/${playbackId}.m3u8?token=`));
  assert.equal(await mux.issueMuxPlayback(db, "asset_missing"), null);
  assert.equal(await mux.issueMuxPlayback(db, "asset_bad"), null, "a malformed id is never signed");
});

test("without a signing key nothing is configured or issued", async () => {
  const bare = await load("lib/server/mux-playback.ts", { env: {} });
  assert.equal(bare.muxPlaybackConfigured(), false);
  assert.equal(
    await bare.issueMuxPlayback(
      {
        prepare() {
          throw new Error("not reached");
        },
      },
      "asset_ready",
    ),
    null,
  );
});

test("thumbnail dimensions are signed claims and cannot crop or stretch the source", async () => {
  const token = await mux.signMuxPlaybackToken(playbackId, mux.muxSigningKey(), "t", 0, {
    width: 800,
    fit_mode: "preserve",
  });
  const claims = decode(token.split(".")[1]);
  assert.equal(claims.aud, "t");
  assert.equal(claims.width, 800);
  assert.equal(claims.fit_mode, "preserve");
  const video = await mux.signMuxPlaybackToken(playbackId, mux.muxSigningKey(), "v", 0, {
    width: 800,
    fit_mode: "preserve",
  });
  assert.equal(decode(video.split(".")[1]).width, undefined);
});

test("short Story lifetimes coexist with thumbnail claims and retain the existing bounds", async () => {
  const now = Date.UTC(2026, 9, 24, 12);
  const options = { width: 800, fit_mode: "preserve", time: 1 };
  for (const [requested, expected] of [
    [120, 120],
    [120.9, 120],
    [0, 30],
    [10000, 7200],
  ]) {
    for (const audience of ["v", "t"]) {
      const token = await mux.signMuxPlaybackToken(
        playbackId,
        mux.muxSigningKey(),
        audience,
        now,
        options,
        requested,
      );
      const claims = decode(token.split(".")[1]);
      assert.equal(claims.exp, now / 1000 + expected);
      assert.equal(claims.aud, audience);
      assert.equal(claims.width, audience === "t" ? 800 : undefined);
      assert.equal(claims.fit_mode, audience === "t" ? "preserve" : undefined);
      assert.equal(claims.time, audience === "t" ? 1 : undefined);
    }
  }
});

test("a live show can ask for eight hours and no more", async () => {
  const now = Date.UTC(2026, 9, 24, 12);
  const token = await mux.signMuxPlaybackToken(
    playbackId,
    mux.muxSigningKey(),
    "v",
    now,
    undefined,
    100_000,
    undefined,
    mux.MUX_LIVE_TOKEN_SECONDS,
  );
  assert.equal(decode(token.split(".")[1]).exp, now / 1000 + 8 * 60 * 60);
});

test("the signing key is accepted as Mux hands it out: base64 of a PKCS#1 PEM", async () => {
  const pkcs1Pem = privateKey.export({ type: "pkcs1", format: "pem" });
  for (const value of [
    Buffer.from(pkcs1Pem).toString("base64"),
    pkcs1Pem,
    privateKey.export({ type: "pkcs8", format: "pem" }),
  ]) {
    const keyed = await load("lib/server/mux-playback.ts", {
      env: { MUX_SIGNING_KEY_ID: "SigningKey0123456789", MUX_SIGNING_PRIVATE_KEY: value },
    });
    const token = await keyed.signMuxPlaybackToken(playbackId, keyed.muxSigningKey(), "v");
    const [header, payload, signature] = token.split(".");
    const verify = createVerify("RSA-SHA256");
    verify.update(`${header}.${payload}`);
    assert.ok(verify.verify(publicKey, Buffer.from(signature, "base64url")));
  }
});
