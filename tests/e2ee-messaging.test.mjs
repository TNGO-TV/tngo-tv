/** The first encrypted chat's own protocol, which only the phone app still uses
 * until it moves to crypto/chat-core. */
import test from "node:test";
import assert from "node:assert/strict";
import * as crypto from "../mobile/src/e2ee-crypto.ts";

const devices = () =>
  ["a", "b", "c"].map((id) => crypto.createDevice("account-" + id, "device-" + id));
const members = (d) =>
  d.map((v) => ({ deviceId: v.bundle.deviceId, fingerprint: crypto.fingerprint(v.bundle) }));
const header = (d, recipient, kind = "pairwise", epoch = 1, counter = 0) => ({
  version: 1,
  kind,
  conversationId: "group",
  senderDeviceId: d[0].bundle.deviceId,
  recipientDeviceId: recipient.bundle.deviceId,
  messageId: globalThis.crypto.randomUUID(),
  epoch,
  counter,
  membership: crypto.membershipDigest(members(d)),
  expiresAt: Date.now() + 50000,
});

test("Noble pairwise round trip binds identities, AAD, nonce, message id and verified pins; tamper and wrong key fail", () => {
  const d = devices(),
    h = header(d, d[1]),
    pin = crypto.fingerprint(d[1].bundle),
    senderPin = crypto.fingerprint(d[0].bundle);
  const e = crypto.encryptPairwise(d[0], d[1].bundle, pin, h, "synthetic private text");
  assert.equal(crypto.decryptPairwise(d[1], d[0].bundle, senderPin, e), "synthetic private text");
  const other = crypto.encryptPairwise(d[0], d[1].bundle, pin, h, "synthetic private text");
  assert.notEqual(e.nonce_b64, other.nonce_b64);
  for (const tamper of [
    (x) => (x.header.messageId = "other"),
    (x) => (x.header.conversationId = "other"),
    (x) =>
      (x.ciphertext_b64 = (x.ciphertext_b64[0] === "A" ? "B" : "A") + x.ciphertext_b64.slice(1)),
    (x) => (x.header.recipientDeviceId = "device-c"),
  ]) {
    const bad = structuredClone(e);
    tamper(bad);
    assert.throws(() => crypto.decryptPairwise(d[1], d[0].bundle, senderPin, bad));
  }
  assert.throws(() => crypto.decryptPairwise(d[2], d[0].bundle, senderPin, e));
  assert.throws(() =>
    crypto.decryptPairwise({ ...d[1], prekey: d[2].prekey }, d[0].bundle, senderPin, e),
  );
  assert.throws(() => crypto.encryptPairwise(d[0], d[1].bundle, "0".repeat(64), h, "synthetic"));
  assert.throws(() => crypto.pinDevice(d[1].bundle, pin, "0".repeat(64)));
  const badBundle = structuredClone(d[1].bundle);
  badBundle.prekey = d[2].bundle.prekey;
  assert.throws(() => crypto.verifyBundle(badBundle));
});

test("Sender Keys fanout is signed per sender; removing a member automatically replaces the chain at the new epoch", () => {
  const d = devices(),
    state = crypto.rotateSenderKey(undefined, "group", d[0].bundle.deviceId, 1, members(d));
  for (const recipient of d.slice(1)) {
    const packageEnvelope = crypto.encryptPairwise(
      d[0],
      recipient.bundle,
      crypto.fingerprint(recipient.bundle),
      header(d, recipient),
      JSON.stringify(state),
    );
    const received = JSON.parse(
      crypto.decryptPairwise(
        recipient,
        d[0].bundle,
        crypto.fingerprint(d[0].bundle),
        packageEnvelope,
      ),
    );
    const h = header(d, recipient, "sender-key");
    const message = crypto.encryptSenderKey(state, d[0], h, "before removal");
    assert.equal(
      crypto.decryptSenderKey(
        received,
        recipient.bundle.deviceId,
        d[0].bundle,
        crypto.fingerprint(d[0].bundle),
        message.envelope,
      ).plaintext,
      "before removal",
    );
  }
  const remaining = d.slice(0, 2),
    rotated = crypto.rotateSenderKey(state, "group", d[0].bundle.deviceId, 2, members(remaining));
  assert.notEqual(rotated.chainKey, state.chainKey);
  assert.notEqual(rotated.keyId, state.keyId);
  assert.throws(() =>
    crypto.rotateSenderKey(state, "group", d[0].bundle.deviceId, 1, members(remaining)),
  );
  const message = crypto.encryptSenderKey(
    rotated,
    d[0],
    header(remaining, d[1], "sender-key", 2),
    "after removal",
  );
  assert.equal(
    crypto.decryptSenderKey(
      rotated,
      d[1].bundle.deviceId,
      d[0].bundle,
      crypto.fingerprint(d[0].bundle),
      message.envelope,
    ).plaintext,
    "after removal",
  );
  assert.throws(() =>
    crypto.decryptSenderKey(
      state,
      d[2].bundle.deviceId,
      d[0].bundle,
      crypto.fingerprint(d[0].bundle),
      message.envelope,
    ),
  );
  assert.throws(() =>
    crypto.encryptSenderKey(
      rotated,
      d[1],
      { ...message.envelope.header, senderDeviceId: d[1].bundle.deviceId },
      "forged",
    ),
  );
});
