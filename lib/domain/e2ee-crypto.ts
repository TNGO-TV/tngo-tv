/**
 * Noble primitives, not an independently audited messaging protocol. Pairwise
 * envelopes use ephemeral X25519, HKDF-SHA256 and XChaCha20-Poly1305, with an
 * Ed25519 sender signature. This is NOT Signal, MLS or a Double Ratchet.
 * Public keys must be verified out-of-band before pinning. No plaintext fallback.
 */
import { ed25519, x25519 } from "@noble/curves/ed25519.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, concatBytes } from "@noble/hashes/utils.js";

export const E2EE_RELAY_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const E2EE_DISAPPEAR_24H_MS = 24 * 60 * 60 * 1000;
export const E2EE_DISAPPEAR_7D_MS = 7 * 24 * 60 * 60 * 1000;
export type DisappearTimer = "off" | "24h" | "7d";
export type DeliveryReceiptRecord = { expected: string[]; acknowledged: string[] };
export type Entropy = (length: number) => Uint8Array;
export type LocalHistoryItem = {
  id: string;
  conversationId: string;
  body: string;
  createdAt: number;
  expiresAt: number | null;
  senderDeviceId?: string;
};
export function disappearDurationMs(timer: boolean | DisappearTimer | undefined): number | null {
  if (timer === "7d") return E2EE_DISAPPEAR_7D_MS;
  if (timer === true || timer === "24h") return E2EE_DISAPPEAR_24H_MS;
  return null;
}
export function deliveryReceiptKey(message: {
  conversationId: string;
  senderDeviceId?: string;
  id: string;
}) {
  return [message.conversationId, message.senderDeviceId ?? "", message.id].join(":");
}
export function encryptedDeliveryStatus(
  message: Pick<LocalHistoryItem, "id" | "conversationId" | "senderDeviceId">,
  state: AccountE2eeState | null,
  overrideReceipt?: DeliveryReceiptRecord,
  now = Date.now(),
): "Queued" | "Delivered" | "Unconfirmed" {
  const stored = (
    state?.protocolState?.delivery as Record<string, DeliveryReceiptRecord> | undefined
  )?.[deliveryReceiptKey(message)];
  const receipt = overrideReceipt ?? stored;
  if (receipt?.expected.length && receipt.expected.every((id) => receipt.acknowledged.includes(id)))
    return "Delivered";
  const outgoing = (state?.protocolState?.outgoing ?? []) as CipherEnvelope[];
  return outgoing.some(
    (e) =>
      e.header.kind === "sender-key" &&
      e.header.conversationId === message.conversationId &&
      e.header.messageId === message.id &&
      e.header.senderDeviceId === message.senderDeviceId &&
      e.header.expiresAt > now,
  )
    ? "Queued"
    : "Unconfirmed";
}
export type AccountE2eeState = {
  version: 1;
  history: LocalHistoryItem[];
  pins: Record<string, string>;
  encryptedConversations: string[];
  protocolState: Record<string, unknown>;
};
export type GroupMetadata = {
  id: string;
  name: string;
  kind: string;
  event_id: string | null;
  owner_profile_id: string;
  epoch: number;
  membership: string;
  devices: (DeviceBundle & { profileId: string })[];
  members: { id: string; name: string }[];
};
export const randomBytes: Entropy = (length) =>
  globalThis.crypto.getRandomValues(new Uint8Array(length));
const utf8 = (value: string) => new TextEncoder().encode(value);
const canonical = (value: unknown) => utf8(JSON.stringify(value));
const fail = (): never => {
  throw new Error("E2EE_INVALID");
};
export function bytes(value: string, length?: number) {
  if (typeof value !== "string" || !/^(?:[0-9a-f]{2})+$/.test(value)) return fail();
  const result = hexToBytes(value);
  if (length !== undefined && result.length !== length) return fail();
  return result;
}
export function e2eeId(value: string) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_:.-]{1,160}$/.test(value)) return fail();
  return value;
}
export function encode64(value: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < value.length; offset += 8192)
    binary += String.fromCharCode(...value.subarray(offset, offset + 8192));
  return btoa(binary);
}
export function decode64(value: string, max = 16384) {
  if (typeof value !== "string" || value.length > max * 2 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value))
    return fail();
  const result = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  if (result.length > max || encode64(result) !== value) return fail();
  return result;
}
export type DeviceBundle = {
  version: 1;
  accountId: string;
  deviceId: string;
  identityKey: string;
  signingKey: string;
  prekey: string;
  expiresAt: number;
  signature: string;
};
export type DeviceSecrets = {
  identity: string;
  signing: string;
  prekey: string;
  bundle: DeviceBundle;
};
const bundleContent = (b: DeviceBundle) =>
  canonical([
    "tngo-prekey-v1",
    b.accountId,
    b.deviceId,
    b.identityKey,
    b.signingKey,
    b.prekey,
    b.expiresAt,
  ]);
export function createDevice(
  accountId: string,
  deviceId: string,
  entropy = randomBytes,
  now = Date.now(),
): DeviceSecrets {
  e2eeId(accountId);
  e2eeId(deviceId);
  const identity = entropy(32),
    signing = entropy(32),
    prekey = entropy(32);
  const bundle: DeviceBundle = {
    version: 1,
    accountId,
    deviceId,
    identityKey: bytesToHex(x25519.getPublicKey(identity)),
    signingKey: bytesToHex(ed25519.getPublicKey(signing)),
    prekey: bytesToHex(x25519.getPublicKey(prekey)),
    expiresAt: now + 30 * 86400000,
    signature: "",
  };
  bundle.signature = bytesToHex(ed25519.sign(bundleContent(bundle), signing));
  return {
    identity: bytesToHex(identity),
    signing: bytesToHex(signing),
    prekey: bytesToHex(prekey),
    bundle,
  };
}
export function verifyBundle(bundle: DeviceBundle, now = Date.now()) {
  if (
    bundle.version !== 1 ||
    !Number.isSafeInteger(bundle.expiresAt) ||
    bundle.expiresAt <= now ||
    bundle.expiresAt > now + 31 * 86400000
  )
    return fail();
  e2eeId(bundle.accountId);
  e2eeId(bundle.deviceId);
  bytes(bundle.identityKey, 32);
  bytes(bundle.prekey, 32);
  if (
    !ed25519.verify(
      bytes(bundle.signature, 64),
      bundleContent(bundle),
      bytes(bundle.signingKey, 32),
    )
  )
    return fail();
  return bundle;
}
export function fingerprint(bundle: DeviceBundle) {
  return bytesToHex(
    sha256(
      canonical([
        "tngo-device-v1",
        bundle.accountId,
        bundle.deviceId,
        bundle.identityKey,
        bundle.signingKey,
      ]),
    ),
  );
}
export function pinDevice(
  bundle: DeviceBundle,
  confirmedFingerprint: string,
  previous?: string,
  now = Date.now(),
) {
  verifyBundle(bundle, now);
  const actual = fingerprint(bundle);
  if (previous && previous !== actual) throw new Error("E2EE_IDENTITY_CHANGED");
  if (confirmedFingerprint !== actual) throw new Error("E2EE_VERIFICATION_REQUIRED");
  return actual;
}
export type EnvelopeHeader = {
  version: 1;
  kind: "pairwise" | "sender-key";
  conversationId: string;
  senderDeviceId: string;
  recipientDeviceId: string;
  messageId: string;
  epoch: number;
  counter: number;
  membership: string;
  expiresAt: number;
};
export type CipherEnvelope = {
  header: EnvelopeHeader;
  ephemeralKey: string;
  nonce_b64: string;
  ciphertext_b64: string;
  signature: string;
};
export function headerBytes(h: EnvelopeHeader) {
  for (const id of [h.conversationId, h.senderDeviceId, h.recipientDeviceId, h.messageId])
    e2eeId(id);
  if (
    h.version !== 1 ||
    !["pairwise", "sender-key"].includes(h.kind) ||
    !Number.isSafeInteger(h.epoch) ||
    h.epoch < 1 ||
    !Number.isSafeInteger(h.counter) ||
    h.counter < 0 ||
    !Number.isSafeInteger(h.expiresAt)
  )
    return fail();
  bytes(h.membership, 32);
  return canonical([
    "tngo-envelope-v1",
    h.kind,
    h.conversationId,
    h.senderDeviceId,
    h.recipientDeviceId,
    h.messageId,
    h.epoch,
    h.counter,
    h.membership,
    h.expiresAt,
  ]);
}
const signedContent = (e: CipherEnvelope) =>
  concatBytes(headerBytes(e.header), canonical([e.ephemeralKey, e.nonce_b64, e.ciphertext_b64]));
function assertSender(e: CipherEnvelope, sender: DeviceBundle, pinned: string, now: number) {
  verifyBundle(sender, now);
  if (
    fingerprint(sender) !== pinned ||
    e.header.senderDeviceId !== sender.deviceId ||
    e.header.expiresAt <= now
  )
    return fail();
  if (!ed25519.verify(bytes(e.signature, 64), signedContent(e), bytes(sender.signingKey, 32)))
    return fail();
}
function seal(
  key: Uint8Array,
  h: EnvelopeHeader,
  plaintext: string,
  sender: DeviceSecrets,
  ephemeralKey: string,
  entropy: Entropy,
) {
  const body = utf8(plaintext);
  if (body.length > 8192 || h.senderDeviceId !== sender.bundle.deviceId) return fail();
  const nonce = entropy(24);
  const e: CipherEnvelope = {
    header: { ...h },
    ephemeralKey,
    nonce_b64: encode64(nonce),
    ciphertext_b64: encode64(xchacha20poly1305(key, nonce, headerBytes(h)).encrypt(body)),
    signature: "",
  };
  e.signature = bytesToHex(ed25519.sign(signedContent(e), bytes(sender.signing, 32)));
  return e;
}
function open(key: Uint8Array, e: CipherEnvelope) {
  const nonce = decode64(e.nonce_b64, 24);
  if (nonce.length !== 24) return fail();
  return new TextDecoder("utf-8", { fatal: true }).decode(
    xchacha20poly1305(key, nonce, headerBytes(e.header)).decrypt(decode64(e.ciphertext_b64, 8208)),
  );
}
function pairKey(shared: Uint8Array, header: EnvelopeHeader, recipient: DeviceBundle) {
  return hkdf(
    sha256,
    shared,
    sha256(headerBytes(header)),
    canonical(["tngo-pairwise-v1", fingerprint(recipient)]),
    32,
  );
}
export function encryptPairwise(
  sender: DeviceSecrets,
  recipient: DeviceBundle,
  pinned: string,
  header: EnvelopeHeader,
  plaintext: string,
  entropy = randomBytes,
  now = Date.now(),
) {
  verifyBundle(recipient, now);
  if (
    fingerprint(recipient) !== pinned ||
    header.kind !== "pairwise" ||
    header.recipientDeviceId !== recipient.deviceId
  )
    return fail();
  const ephemeral = entropy(32);
  const key = pairKey(
    x25519.getSharedSecret(ephemeral, bytes(recipient.prekey, 32)),
    header,
    recipient,
  );
  return seal(key, header, plaintext, sender, bytesToHex(x25519.getPublicKey(ephemeral)), entropy);
}
export function decryptPairwise(
  recipient: DeviceSecrets,
  sender: DeviceBundle,
  pinned: string,
  e: CipherEnvelope,
  now = Date.now(),
) {
  assertSender(e, sender, pinned, now);
  if (e.header.kind !== "pairwise" || e.header.recipientDeviceId !== recipient.bundle.deviceId)
    return fail();
  return open(
    pairKey(
      x25519.getSharedSecret(bytes(recipient.prekey, 32), bytes(e.ephemeralKey, 32)),
      e.header,
      recipient.bundle,
    ),
    e,
  );
}
export type MemberDevice = { deviceId: string; fingerprint: string };
export function membershipDigest(members: MemberDevice[]) {
  if (
    !members.length ||
    members.length > 100 ||
    new Set(members.map((m) => m.deviceId)).size !== members.length
  )
    return fail();
  const sorted = members
    .map((m) => [e2eeId(m.deviceId), bytesToHex(bytes(m.fingerprint, 32))])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return bytesToHex(sha256(canonical(sorted)));
}
export type SenderKey = {
  conversationId: string;
  senderDeviceId: string;
  epoch: number;
  membership: string;
  chainKey: string;
  counter: number;
  keyId: string;
};
/** Caller must distribute the returned NEW state to every verified remaining device
 * before sending. A membership/device change always replaces the whole chain. */
export function rotateSenderKey(
  previous: SenderKey | undefined,
  conversationId: string,
  senderDeviceId: string,
  epoch: number,
  members: MemberDevice[],
  entropy = randomBytes,
): SenderKey {
  const membership = membershipDigest(members);
  if (
    !members.some((m) => m.deviceId === senderDeviceId) ||
    !Number.isSafeInteger(epoch) ||
    epoch < 1
  )
    return fail();
  if (previous) {
    if (
      previous.conversationId !== conversationId ||
      previous.senderDeviceId !== senderDeviceId ||
      epoch < previous.epoch
    )
      return fail();
    if (previous.membership === membership && previous.epoch === epoch) return previous;
    if (epoch <= previous.epoch) throw new Error("E2EE_ROTATION_REQUIRED");
  }
  return {
    conversationId: e2eeId(conversationId),
    senderDeviceId: e2eeId(senderDeviceId),
    epoch,
    membership,
    chainKey: bytesToHex(entropy(32)),
    counter: 0,
    keyId: bytesToHex(entropy(16)),
  };
}
const advance = (key: Uint8Array) => ({
  message: hmac(sha256, key, new Uint8Array([1])),
  next: hmac(sha256, key, new Uint8Array([2])),
});
export function encryptSenderKey(
  state: SenderKey,
  sender: DeviceSecrets,
  header: EnvelopeHeader,
  text: string,
  entropy = randomBytes,
) {
  if (
    header.kind !== "sender-key" ||
    header.conversationId !== state.conversationId ||
    header.senderDeviceId !== state.senderDeviceId ||
    header.epoch !== state.epoch ||
    header.membership !== state.membership ||
    header.counter !== state.counter
  )
    return fail();
  const step = advance(bytes(state.chainKey, 32));
  return {
    envelope: seal(step.message, header, text, sender, state.keyId, entropy),
    next: { ...state, chainKey: bytesToHex(step.next), counter: state.counter + 1 },
  };
}
export function decryptSenderKey(
  state: SenderKey,
  recipientDeviceId: string,
  sender: DeviceBundle,
  pinned: string,
  e: CipherEnvelope,
  now = Date.now(),
) {
  assertSender(e, sender, pinned, now);
  const h = e.header;
  if (
    h.kind !== "sender-key" ||
    h.recipientDeviceId !== recipientDeviceId ||
    h.conversationId !== state.conversationId ||
    h.senderDeviceId !== state.senderDeviceId ||
    h.epoch !== state.epoch ||
    h.membership !== state.membership ||
    e.ephemeralKey !== state.keyId ||
    h.counter < state.counter ||
    h.counter - state.counter > 128
  )
    return fail();
  let key = bytes(state.chainKey, 32);
  for (let counter = state.counter; counter < h.counter; counter++) key = advance(key).next;
  const step = advance(key);
  return {
    plaintext: open(step.message, e),
    next: { ...state, chainKey: bytesToHex(step.next), counter: h.counter + 1 },
  };
}

/** Account history uses a separate random local key and a fresh AEAD nonce. */
export function encryptLocal(key: string, accountId: string, text: string, entropy = randomBytes) {
  const nonce = entropy(24);
  return JSON.stringify({
    version: 1,
    nonce: encode64(nonce),
    ciphertext: encode64(
      xchacha20poly1305(bytes(key, 32), nonce, canonical(["tngo-local-v1", accountId])).encrypt(
        utf8(text),
      ),
    ),
  });
}
export function decryptLocal(key: string, accountId: string, payload: string) {
  const p = JSON.parse(payload);
  if (p.version !== 1) return fail();
  const nonce = decode64(p.nonce, 24);
  if (nonce.length !== 24) return fail();
  return new TextDecoder("utf-8", { fatal: true }).decode(
    xchacha20poly1305(bytes(key, 32), nonce, canonical(["tngo-local-v1", accountId])).decrypt(
      decode64(p.ciphertext, 4 * 1024 * 1024),
    ),
  );
}

export type DeviceCommand = {
  action: string;
  deviceId: string;
  issuedAt: number;
  requestId: string;
  payload: Record<string, unknown>;
  signature: string;
};
const commandBytes = (c: DeviceCommand) =>
  canonical(["tngo-command-v1", c.action, c.deviceId, c.issuedAt, c.requestId, c.payload]);
export function signDeviceCommand(
  device: DeviceSecrets,
  action: string,
  payload: Record<string, unknown>,
  requestId: string,
  now = Date.now(),
): DeviceCommand {
  const c: DeviceCommand = {
    action: e2eeId(action),
    deviceId: device.bundle.deviceId,
    issuedAt: now,
    requestId: e2eeId(requestId),
    payload,
    signature: "",
  };
  c.signature = bytesToHex(ed25519.sign(commandBytes(c), bytes(device.signing, 32)));
  return c;
}
export function verifyDeviceCommand(bundle: DeviceBundle, c: DeviceCommand, now = Date.now()) {
  verifyBundle(bundle, now);
  if (
    c.deviceId !== bundle.deviceId ||
    !Number.isSafeInteger(c.issuedAt) ||
    Math.abs(now - c.issuedAt) > 60000 ||
    !c.payload ||
    typeof c.payload !== "object" ||
    Array.isArray(c.payload)
  )
    return fail();
  e2eeId(c.action);
  e2eeId(c.requestId);
  if (!ed25519.verify(bytes(c.signature, 64), commandBytes(c), bytes(bundle.signingKey, 32)))
    return fail();
}

/** Client orchestration shared by native and web; persistence is injected. A
 * failed encrypted operation never calls a legacy endpoint. Outbox retry is
 * bounded by the signed envelope expiry; no offline-delivery guarantee. */
export interface E2eeAccountStore {
  exclusive?<T>(action: () => Promise<T>): Promise<T>;
  read(now?: number): Promise<AccountE2eeState>;
  update(
    change: (state: AccountE2eeState) => AccountE2eeState,
    now?: number,
  ): Promise<AccountE2eeState>;
}
type ProtocolState = {
  outgoing: CipherEnvelope[];
  senderKeys: Record<string, SenderKey>;
  incomingKeys: Record<string, SenderKey>;
  seen: string[];
  conversations: Record<string, { kind: string; epoch: number }>;
  delivery: Record<string, DeliveryReceiptRecord>;
};
function protocol(state: AccountE2eeState): ProtocolState {
  const p = state.protocolState as Partial<ProtocolState>;
  return {
    outgoing: p.outgoing ?? [],
    senderKeys: p.senderKeys ?? {},
    incomingKeys: p.incomingKeys ?? {},
    seen: p.seen ?? [],
    conversations: p.conversations ?? {},
    delivery: p.delivery ?? {},
  };
}
function trimDelivery(delivery: Record<string, DeliveryReceiptRecord>) {
  const keys = Object.keys(delivery);
  if (keys.length <= 250) return delivery;
  const trimmed: Record<string, DeliveryReceiptRecord> = {};
  for (const k of keys.slice(-250)) trimmed[k] = delivery[k];
  return trimmed;
}
export function createE2eeSession(
  device: DeviceSecrets,
  store: E2eeAccountStore,
  request: (input: Record<string, unknown>) => Promise<Record<string, unknown>>,
  entropy = randomBytes,
) {
  let closed = false,
    pending = Promise.resolve();
  const check = () => {
    if (closed) throw new Error("E2EE_SESSION_CLOSED");
  };
  const uid = () => bytesToHex(entropy(16));
  const rpc = async (action: string, payload: Record<string, unknown> = {}) => {
    check();
    const result = await request({ ...signDeviceCommand(device, action, payload, uid()) });
    check();
    return result;
  };
  const serial = <T>(action: () => Promise<T>) => {
    const next = pending.then(() => {
      check();
      return store.exclusive ? store.exclusive(action) : action();
    });
    pending = next.then(
      () => {},
      () => {},
    );
    return next;
  };
  const validateGroup = (value: unknown): GroupMetadata => {
    const group = value as GroupMetadata;
    if (
      !group ||
      !Array.isArray(group.devices) ||
      !Array.isArray(group.members) ||
      !["dm", "squad", "team", "public"].includes(group.kind) ||
      !Number.isSafeInteger(group.epoch) ||
      group.epoch < 1
    )
      return fail();
    e2eeId(group.id);
    group.devices.forEach((d) => verifyBundle(d));
    if (
      group.membership !==
      membershipDigest(
        group.devices.map((d) => ({ deviceId: d.deviceId, fingerprint: fingerprint(d) })),
      )
    )
      return fail();
    return group;
  };
  const rememberGroup = async (group: GroupMetadata) => {
    await store.update((s) => {
      const p = protocol(s),
        prior = p.conversations[group.id];
      if (prior && (prior.kind !== group.kind || prior.epoch > group.epoch))
        throw new Error("E2EE_DOWNGRADE_FORBIDDEN");
      p.conversations[group.id] = { kind: group.kind, epoch: group.epoch };
      s.protocolState = p;
      if (!s.encryptedConversations.includes(group.id)) s.encryptedConversations.push(group.id);
      return s;
    });
    return group;
  };
  const metadata = async (groupId: string) => {
    const group = validateGroup((await rpc("metadata", { groupId })).group);
    if (group.id !== groupId) return fail();
    return await rememberGroup(group);
  };
  const trusted = (state: AccountE2eeState, bundle: DeviceBundle, publicRoom = false) =>
    publicRoom
      ? fingerprint(bundle)
      : bundle.deviceId === device.bundle.deviceId &&
          fingerprint(bundle) === fingerprint(device.bundle)
        ? fingerprint(bundle)
        : state.pins[bundle.deviceId];
  const flush = async () => {
    const state = await store.read(),
      p = protocol(state);
    const currentGroups = new Map<string, GroupMetadata>();
    for (const envelope of p.outgoing) {
      if (envelope.header.expiresAt <= Date.now()) continue;
      let current = currentGroups.get(envelope.header.conversationId);
      if (!current) {
        current = await metadata(envelope.header.conversationId);
        currentGroups.set(current.id, current);
      }
      if (
        current.epoch !== envelope.header.epoch ||
        current.membership !== envelope.header.membership
      ) {
        await store.update((s) => {
          const next = protocol(s);
          next.outgoing = next.outgoing.filter(
            (e) =>
              e.header.messageId !== envelope.header.messageId ||
              e.header.recipientDeviceId !== envelope.header.recipientDeviceId,
          );
          s.protocolState = next;
          return s;
        });
        continue; // Never re-encrypt an old send for a newly changed membership.
      }
      const result = await rpc("push", { envelope });
      if (result.status === "acknowledged")
        await store.update((s) => {
          const next = protocol(s);
          next.outgoing = next.outgoing.filter(
            (e) =>
              e.header.messageId !== envelope.header.messageId ||
              e.header.recipientDeviceId !== envelope.header.recipientDeviceId,
          );
          if (envelope.header.kind === "sender-key") {
            const key = deliveryReceiptKey({
              conversationId: envelope.header.conversationId,
              senderDeviceId: envelope.header.senderDeviceId,
              id: envelope.header.messageId,
            });
            const record = next.delivery[key];
            if (record && !record.acknowledged.includes(envelope.header.recipientDeviceId)) {
              record.acknowledged = [...record.acknowledged, envelope.header.recipientDeviceId];
            }
          }
          s.protocolState = next;
          return s;
        });
    }
    // Expired messages remain in local history but no longer retry. UI reports
    // them as unconfirmed; a new explicit Send creates a new message identity.
    await store.update((s) => {
      const next = protocol(s);
      next.outgoing = next.outgoing.filter((e) => e.header.expiresAt > Date.now());
      s.protocolState = next;
      return s;
    });
  };
  return {
    close() {
      closed = true;
    },
    async enroll() {
      check();
      await request({ action: "register", bundle: device.bundle });
      check();
    },
    async groups() {
      const rows = (await rpc("list")).groups;
      if (!Array.isArray(rows)) return fail();
      const groups: GroupMetadata[] = [];
      for (const row of rows) groups.push(await rememberGroup(validateGroup(row)));
      return groups;
    },
    async create(
      name: string,
      kind: "dm" | "squad" | "team" | "public",
      members: string[],
      eventId: string | null,
    ) {
      const id = uid(),
        group = validateGroup((await rpc("create", { id, name, kind, members, eventId })).group);
      if (group.id !== id || group.kind !== kind) return fail();
      return await rememberGroup(group);
    },
    async devices() {
      const data = await rpc("devices");
      if (!Array.isArray(data.devices)) return fail();
      return data.devices.map(
        (d: { device_id: string; revoked_at: number | null; prekey_expires_at: number }) => {
          e2eeId(d.device_id);
          if (d.revoked_at !== null && !Number.isSafeInteger(d.revoked_at)) return fail();
          return d;
        },
      );
    },
    async rooms() {
      const data = await rpc("rooms");
      if (!Array.isArray(data.rooms) || !Array.isArray(data.events)) return fail();
      const events = data.events.map((v: { id: string; name: string }) => {
        e2eeId(v.id);
        if (typeof v.name !== "string" || v.name.length > 200) return fail();
        return { id: v.id, name: v.name };
      });
      const rooms = data.rooms.map((v: { id: string; name: string; event_id: string }) => {
        e2eeId(v.id);
        e2eeId(v.event_id);
        if (typeof v.name !== "string" || v.name.length > 80) return fail();
        return { id: v.id, name: v.name, event_id: v.event_id };
      });
      return { events, rooms };
    },
    async join(groupId: string) {
      const group = validateGroup((await rpc("join", { groupId })).group);
      if (group.id !== groupId || group.kind !== "public") return fail();
      return await rememberGroup(group);
    },
    async revoke(deviceId: string) {
      return await rpc("revoke", { deviceId });
    },
    async add(groupId: string, profileId: string) {
      const group = validateGroup((await rpc("add", { groupId, profileId })).group);
      if (group.id !== groupId) return fail();
      return await rememberGroup(group);
    },
    async remove(groupId: string, profileId: string) {
      const group = validateGroup((await rpc("remove", { groupId, profileId })).group);
      if (group.id !== groupId) return fail();
      return await rememberGroup(group);
    },
    async pin(bundle: DeviceBundle, confirmed: string) {
      await store.update((s) => {
        s.pins[bundle.deviceId] = pinDevice(bundle, confirmed, s.pins[bundle.deviceId]);
        return s;
      });
    },
    send(groupId: string, body: string, disappear: boolean | DisappearTimer = false) {
      return serial(async () => {
        if (!body.trim() || body.length > 2000) return fail();
        const group = await metadata(groupId),
          state = await store.read();
        if (
          group.kind !== "public" &&
          group.members.some((m) => !group.devices.some((d) => d.profileId === m.id))
        )
          throw new Error("E2EE_MEMBER_DEVICE_REQUIRED");
        for (const bundle of group.devices)
          if (trusted(state, bundle, group.kind === "public") !== fingerprint(bundle))
            throw new Error("E2EE_VERIFICATION_REQUIRED");
        const p = protocol(state),
          prior = p.senderKeys[groupId];
        const nextKey = rotateSenderKey(
          prior,
          groupId,
          device.bundle.deviceId,
          group.epoch,
          group.devices.map((d) => ({ deviceId: d.deviceId, fingerprint: fingerprint(d) })),
          entropy,
        );
        const targets = group.devices.filter((d) => d.deviceId !== device.bundle.deviceId),
          expiresAt = Date.now() + E2EE_RELAY_TTL_MS,
          messageId = uid();
        const header = (
          recipientDeviceId: string,
          kind: "pairwise" | "sender-key",
          id: string,
        ): EnvelopeHeader => ({
          version: 1,
          kind,
          conversationId: groupId,
          senderDeviceId: device.bundle.deviceId,
          recipientDeviceId,
          messageId: id,
          epoch: group.epoch,
          counter: nextKey.counter,
          membership: group.membership,
          expiresAt,
        });
        const envelopes: CipherEnvelope[] = [];
        // Re-distribute the current chain position with every send so newly
        // added members or reconnecting devices can decrypt new messages.
        for (const target of targets)
          envelopes.push(
            encryptPairwise(
              device,
              target,
              trusted(state, target, group.kind === "public"),
              header(target.deviceId, "pairwise", uid()),
              JSON.stringify({ type: "sender-key", key: nextKey }),
              entropy,
            ),
          );
        let advanced = nextKey;
        const createdAt = Date.now(),
          durationMs = disappearDurationMs(disappear),
          disappearAt = durationMs === null ? null : createdAt + durationMs;
        for (const target of targets) {
          const encrypted = encryptSenderKey(
            nextKey,
            device,
            header(target.deviceId, "sender-key", messageId),
            JSON.stringify({ type: "message", body: body.trim(), createdAt, disappearAt }),
            entropy,
          );
          envelopes.push(encrypted.envelope);
          advanced = encrypted.next;
        }
        check();
        await store.update((s) => {
          const ps = protocol(s);
          ps.senderKeys[groupId] = advanced;
          ps.outgoing.push(...envelopes);
          if (ps.outgoing.length > 200) throw new Error("E2EE_OUTBOX_FULL");
          ps.delivery[
            deliveryReceiptKey({
              conversationId: groupId,
              senderDeviceId: device.bundle.deviceId,
              id: messageId,
            })
          ] = {
            expected: targets.map((t) => t.deviceId),
            acknowledged: [],
          };
          ps.delivery = trimDelivery(ps.delivery);
          s.protocolState = ps;
          if (!s.encryptedConversations.includes(groupId)) s.encryptedConversations.push(groupId);
          s.history.push({
            id: messageId,
            conversationId: groupId,
            body: body.trim(),
            createdAt,
            expiresAt: disappearAt,
            senderDeviceId: device.bundle.deviceId,
          });
          return s;
        });
        await flush();
      });
    },
    poll() {
      return serial(async () => {
        const result = await rpc("pull");
        if (!Array.isArray(result.envelopes)) return fail();
        const envelopes = result.envelopes as CipherEnvelope[];
        // Key distributions precede messages even if delivery was reordered.
        envelopes.sort(
          (a, b) =>
            a.header.counter - b.header.counter ||
            Number(a.header.kind === "sender-key") - Number(b.header.kind === "sender-key"),
        );
        for (const envelope of envelopes) {
          check();
          const group = await metadata(envelope.header.conversationId),
            state = await store.read(),
            ps = protocol(state);
          if (
            group.epoch !== envelope.header.epoch ||
            group.membership !== envelope.header.membership
          )
            continue;
          const sender = group.devices.find((d) => d.deviceId === envelope.header.senderDeviceId);
          if (!sender || trusted(state, sender, group.kind === "public") !== fingerprint(sender))
            continue;
          const seenId = sender.deviceId + ":" + envelope.header.messageId;
          if (ps.seen.includes(seenId)) {
            await rpc("ack", { messageId: envelope.header.messageId });
            continue;
          }
          if (envelope.header.kind === "pairwise") {
            const decoded = JSON.parse(
              decryptPairwise(
                device,
                sender,
                trusted(state, sender, group.kind === "public"),
                envelope,
              ),
            );
            const key = decoded.key as SenderKey;
            if (
              decoded.type !== "sender-key" ||
              !key ||
              key.senderDeviceId !== sender.deviceId ||
              key.conversationId !== group.id ||
              key.epoch !== group.epoch ||
              key.membership !== group.membership ||
              !Number.isSafeInteger(key.counter) ||
              key.counter < 0
            )
              return fail();
            bytes(key.chainKey, 32);
            bytes(key.keyId, 16);
            await store.update((s) => {
              const p = protocol(s);
              const index = group.id + ":" + sender.deviceId + ":" + key.keyId;
              if (!p.incomingKeys[index] || p.incomingKeys[index].counter < key.counter)
                p.incomingKeys[index] = key;
              p.seen.push(seenId);
              p.seen = p.seen.slice(-1000);
              s.protocolState = p;
              if (!s.encryptedConversations.includes(group.id))
                s.encryptedConversations.push(group.id);
              return s;
            });
          } else {
            const index = group.id + ":" + sender.deviceId + ":" + envelope.ephemeralKey,
              key = ps.incomingKeys[index];
            if (!key) continue; // Missing distribution: never plaintext fallback.
            const opened = decryptSenderKey(
                key,
                device.bundle.deviceId,
                sender,
                trusted(state, sender, group.kind === "public"),
                envelope,
              ),
              value = JSON.parse(opened.plaintext);
            if (
              value.type !== "message" ||
              typeof value.body !== "string" ||
              value.body.length > 2000 ||
              !Number.isSafeInteger(value.createdAt) ||
              (value.disappearAt !== null &&
                (!Number.isSafeInteger(value.disappearAt) ||
                  value.disappearAt <= value.createdAt ||
                  value.disappearAt > value.createdAt + E2EE_DISAPPEAR_7D_MS))
            )
              return fail();
            await store.update((s) => {
              const p = protocol(s);
              p.incomingKeys[index] = opened.next;
              p.seen.push(seenId);
              p.seen = p.seen.slice(-1000);
              s.protocolState = p;
              if (value.disappearAt === null || value.disappearAt > Date.now())
                s.history.push({
                  id: envelope.header.messageId,
                  conversationId: group.id,
                  body: value.body,
                  createdAt: value.createdAt,
                  expiresAt: value.disappearAt,
                  senderDeviceId: sender.deviceId,
                });
              return s;
            });
          }
          // ACK only after verified decryption and successful durable local write.
          await rpc("ack", { messageId: envelope.header.messageId });
        }
        await flush();
        return await store.read();
      });
    },
  };
}
