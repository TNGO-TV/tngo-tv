import { getD1 } from "../../db";
import { opaqueId, REPORT_REASONS, SocialError, textValue } from "../domain/social";
import { getSocialFlare, id, now, socialLimit } from "./social";
import { wroteRow } from "./d1-changes";
import {
  verifyBundle,
  verifyDeviceCommand,
  membershipDigest,
  fingerprint,
  type DeviceBundle,
  type DeviceCommand,
} from "../domain/e2ee-crypto";

// This predicate is repeated at the actual read/write, after any preflight.
// A block or lost follow must take effect even while a request is in flight.
const allowedPair = (
  a: string,
  b: string,
) => `${a}.id<>${b}.id AND ${a}.status='active' AND ${b}.status='active'
 AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=${a}.id AND following_id=${b}.id)
 AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=${b}.id AND following_id=${a}.id)
 AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id=${a}.id AND blocked_id=${b}.id) OR (blocker_id=${b}.id AND blocked_id=${a}.id))`;
const canSeeFlare = (
  who: string,
) => `(p.id=${who} OR p.privacy='public' OR (p.privacy='followers' AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=${who} AND following_id=p.id)))
 AND (f.visibility='public' OR p.id=${who} OR EXISTS(SELECT 1 FROM social_follows WHERE follower_id=${who} AND following_id=p.id))
 AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id=${who} AND blocked_id=p.id) OR (blocked_id=${who} AND blocker_id=p.id))`;
const members = `FROM social_conversations c JOIN social_profiles a ON a.id=?
 JOIN social_profiles b ON b.id=CASE WHEN c.first_profile_id=a.id THEN c.second_profile_id ELSE c.first_profile_id END
 WHERE a.id IN(c.first_profile_id,c.second_profile_id) AND ${allowedPair("a", "b")}`;
type Peer = { id: string; name: string; type: string; verified: number };
type Message = {
  sequence: number;
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  flare_id: string | null;
  shared_flare: number;
  created_at: string;
};

async function peerAccess(viewer: string, target: string) {
  const peer = await getD1()
    .prepare(
      `SELECT b.id,b.name,b.type,b.verified FROM social_profiles a JOIN social_profiles b ON b.id=? WHERE a.id=? AND ${allowedPair("a", "b")}`,
    )
    .bind(opaqueId(target), viewer)
    .first<Peer>();
  if (!peer) throw new SocialError("MESSAGE_ACCESS_REQUIRED", 404);
  return peer;
}
async function conversation(viewer: string, target: string) {
  const pair = [viewer, target].sort();
  return getD1()
    .prepare("SELECT id FROM social_conversations WHERE first_profile_id=? AND second_profile_id=?")
    .bind(...pair)
    .first<{ id: string }>();
}
function cursor(value: unknown) {
  if (value === undefined || value === null || value === "") return 0;
  if (!/^[1-9][0-9]*$/.test(String(value)) || !Number.isSafeInteger(Number(value)))
    throw new SocialError("INVALID_CURSOR");
  return Number(value);
}
async function describe(viewer: string, message: Message) {
  let flare = null;
  if (message.flare_id) {
    try {
      flare = await getSocialFlare(viewer, message.flare_id);
    } catch (error) {
      if (!(error instanceof SocialError) || error.status !== 404) throw error;
    }
  }
  return {
    id: message.id,
    sequence: message.sequence,
    senderId: message.sender_id,
    body: message.body,
    createdAt: message.created_at,
    flare,
    sharedFlare: Boolean(message.shared_flare),
  };
}
export async function messageInbox(viewer: string) {
  const db = getD1();
  const rows = await db
    .prepare(
      `SELECT c.id,b.id profile_id,b.name,b.type,b.verified,
    (SELECT id FROM social_messages WHERE conversation_id=c.id AND status='sent' ORDER BY sequence DESC LIMIT 1) message_id,
    (SELECT body FROM social_messages WHERE conversation_id=c.id AND status='sent' ORDER BY sequence DESC LIMIT 1) preview,
    (SELECT MAX(sequence) FROM social_messages WHERE conversation_id=c.id AND status='sent') latest,
    (SELECT COUNT(*) FROM social_messages m WHERE m.conversation_id=c.id AND m.status='sent' AND m.sender_id<>a.id
      AND m.sequence>COALESCE((SELECT through_sequence FROM social_message_reads WHERE conversation_id=c.id AND profile_id=a.id),0)) unread,
    COALESCE((SELECT muted FROM social_message_reads WHERE conversation_id=c.id AND profile_id=a.id),0) muted
    ${members} ORDER BY latest DESC,c.id LIMIT 50`,
    )
    .bind(viewer)
    .all();
  const contacts = await db
    .prepare(
      `SELECT b.id,b.name,b.type,b.verified FROM social_profiles a JOIN social_profiles b ON ${allowedPair("a", "b")}
    WHERE a.id=? ORDER BY b.name,b.id LIMIT 100`,
    )
    .bind(viewer)
    .all<Peer>();
  const count = await db
    .prepare(
      `SELECT COUNT(*) total FROM social_messages m WHERE m.status='sent' AND m.sender_id<>?
    AND EXISTS(SELECT 1 ${members} AND c.id=m.conversation_id
      AND m.sequence>COALESCE((SELECT through_sequence FROM social_message_reads WHERE conversation_id=c.id AND profile_id=a.id),0))`,
    )
    .bind(viewer, viewer)
    .first<{ total: number }>();
  return {
    conversations: rows.results ?? [],
    contacts: contacts.results ?? [],
    unread: count?.total ?? 0,
  };
}
export async function messageHistory(viewer: string, target: string, before?: string) {
  const profile = await peerAccess(viewer, target),
    selected = await conversation(viewer, target),
    beforeSequence = cursor(before);
  if (!selected) return { profile, items: [], next: null, muted: false };
  const rows = await getD1()
    .prepare(
      `SELECT m.* FROM social_messages m WHERE m.conversation_id=? AND m.status='sent'
    AND (?=0 OR m.sequence<?) AND EXISTS(SELECT 1 ${members} AND c.id=m.conversation_id AND b.id=?)
    ORDER BY m.sequence DESC LIMIT 50`,
    )
    .bind(selected.id, beforeSequence, beforeSequence, viewer, target)
    .all<Message>();
  const items = rows.results ?? [];
  const read = await getD1()
    .prepare("SELECT muted FROM social_message_reads WHERE conversation_id=? AND profile_id=?")
    .bind(selected.id, viewer)
    .first<{ muted: number }>();
  return {
    profile,
    items: await Promise.all(items.toReversed().map((item) => describe(viewer, item))),
    next: items.length === 50 ? items.at(-1)!.sequence : null,
    muted: Boolean(read?.muted),
  };
}
export async function sendSocialMessage(
  viewer: string,
  target: string,
  input: Record<string, unknown>,
) {
  const messageId = opaqueId(input.id),
    body = textValue(input.body ?? "", 2000),
    flareId = input.flareId == null ? null : opaqueId(input.flareId);
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(messageId) ||
    (!body && !flareId)
  )
    throw new SocialError("INVALID_MESSAGE");
  await peerAccess(viewer, target);
  const db = getD1(),
    pair = [viewer, target].sort();
  await db
    .prepare(
      `INSERT INTO social_conversations(id,first_profile_id,second_profile_id,created_at)
    SELECT ?,a.id,b.id,? FROM social_profiles a JOIN social_profiles b ON b.id=? WHERE a.id=? AND ${allowedPair("a", "b")}
    ON CONFLICT(first_profile_id,second_profile_id) DO NOTHING`,
    )
    .bind(id(), now(), pair[1], pair[0])
    .run();
  const selected = await conversation(viewer, target);
  if (!selected) throw new SocialError("MESSAGE_ACCESS_REQUIRED", 404);
  const existing = await db
    .prepare(
      `SELECT m.* FROM social_messages m WHERE m.id=? AND m.sender_id=? AND m.conversation_id=?
    AND EXISTS(SELECT 1 ${members} AND c.id=m.conversation_id AND b.id=?)`,
    )
    .bind(messageId, viewer, selected.id, viewer, target)
    .first<Message>();
  if (!existing) {
    await socialLimit(viewer, "message", 120, 600);
    await db
      .prepare(
        `INSERT INTO social_messages(id,conversation_id,sender_id,body,flare_id,shared_flare,created_at)
      SELECT ?,c.id,a.id,?,?,?,? ${members} AND c.id=? AND b.id=?
      AND (? IS NULL OR EXISTS(SELECT 1 FROM social_flares f JOIN social_profiles p ON p.id=f.profile_id
        WHERE f.id=? AND f.status='published' AND p.status='active' AND ${canSeeFlare("a.id")} AND ${canSeeFlare("b.id")}))
      ON CONFLICT(id) DO NOTHING`,
      )
      .bind(
        messageId,
        body,
        flareId,
        flareId ? 1 : 0,
        now(),
        viewer,
        selected.id,
        target,
        flareId,
        flareId,
      )
      .run();
  }
  const saved = await db
    .prepare(
      `SELECT m.* FROM social_messages m WHERE m.id=? AND m.sender_id=? AND m.conversation_id=?
    AND EXISTS(SELECT 1 ${members} AND c.id=m.conversation_id AND b.id=?)`,
    )
    .bind(messageId, viewer, selected.id, viewer, target)
    .first<Message>();
  if (!saved) throw new SocialError("MESSAGE_UNAVAILABLE", 404);
  if (saved.body !== body || saved.flare_id !== flareId)
    throw new SocialError("MESSAGE_CONFLICT", 409);
  return { message: await describe(viewer, saved) };
}
export async function updateMessageRead(
  viewer: string,
  target: string,
  input: Record<string, unknown>,
  mute = false,
) {
  await peerAccess(viewer, target);
  const selected = await conversation(viewer, target);
  if (!selected) throw new SocialError("NOT_FOUND", 404);
  const sequence = mute ? 0 : cursor(input.throughSequence);
  if ((mute && typeof input.muted !== "boolean") || (!mute && !sequence))
    throw new SocialError("INVALID_INPUT");
  const result = await getD1()
    .prepare(
      `INSERT INTO social_message_reads(conversation_id,profile_id,through_sequence,muted)
    SELECT c.id,a.id,?,? ${members} AND c.id=? AND b.id=?
    AND (?=1 OR EXISTS(SELECT 1 FROM social_messages WHERE conversation_id=c.id AND sequence=?))
    ON CONFLICT(conversation_id,profile_id) DO UPDATE SET through_sequence=MAX(social_message_reads.through_sequence,excluded.through_sequence),
      muted=CASE WHEN ?=1 THEN excluded.muted ELSE social_message_reads.muted END`,
    )
    .bind(
      sequence,
      mute && input.muted ? 1 : 0,
      viewer,
      selected.id,
      target,
      mute ? 1 : 0,
      sequence,
      mute ? 1 : 0,
    )
    .run();
  if (!result.meta.changes) throw new SocialError("MESSAGE_UNAVAILABLE", 404);
  return { ok: true };
}
export async function reportSocialMessage(viewer: string, input: Record<string, unknown>) {
  const target = opaqueId(input.targetId),
    reason = String(input.reason),
    details = textValue(input.details ?? "", 2000);
  if (!(REPORT_REASONS as readonly string[]).includes(reason))
    throw new SocialError("INVALID_REASON");
  await socialLimit(viewer, "report", 20, 600);
  const result = await getD1()
    .prepare(
      `INSERT INTO social_message_reports(id,reporter_id,message_id,target_profile_id,reason,details,created_at)
    SELECT ?,a.id,m.id,m.sender_id,?,?,? FROM social_messages m JOIN social_conversations c ON c.id=m.conversation_id
    JOIN social_profiles a ON a.id=? JOIN social_profiles b ON b.id=CASE WHEN c.first_profile_id=a.id THEN c.second_profile_id ELSE c.first_profile_id END
    WHERE m.id=? AND m.status='sent' AND a.id IN(c.first_profile_id,c.second_profile_id) AND ${allowedPair("a", "b")}
    ON CONFLICT(reporter_id,message_id) DO NOTHING`,
    )
    .bind(id(), reason, details, now(), viewer, target)
    .run();
  if (!result.meta.changes) {
    const prior = await getD1()
      .prepare(
        `SELECT r.id FROM social_message_reports r JOIN social_messages m ON m.id=r.message_id
      WHERE r.reporter_id=? AND r.message_id=? AND EXISTS(SELECT 1 ${members} AND c.id=m.conversation_id)`,
      )
      .bind(viewer, target, viewer)
      .first();
    if (!prior) throw new SocialError("NOT_FOUND", 404);
  }
  return { status: "Reported" };
}

/**
 * Isolated, opt-in E2EE relay building block. No production binding or API route
 * is enabled by this file. The release Worker must authenticate the signed-in
 * account AND device before constructing a RelayRecipient or using this store.
 * Neither D1 nor Durable Object storage is used for envelopes or ACK tombstones.
 *
 * Release integration (not performed here): export EphemeralMessageRelay from
 * the Worker entry; add an E2EE_RELAY namespace/class migration and an explicit
 * default-off capability flag. DO SQL and KV both have PITR: NEVER add storage
 * calls. Restrict binding access to the authorized API Worker; no public DO
 * forwarding endpoint. Disable payload capture in observability/tracing.
 * Memory is lost on eviction/restart. Accepted != delivered; sender retains an
 * encrypted local outbox and retries the identical envelope until recipient ACK
 * or expiry. A retry after restart may redeliver; recipient deduplicates locally.
 * Live queue deletion does not promise provider-level physical memory erasure.
 */
export type RelayEnvelope = {
  header: {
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
  ephemeralKey: string;
  nonce_b64: string;
  ciphertext_b64: string;
  signature: string;
};
export type RelayRecipient = { accountId: string; deviceId: string };
export interface RelayEnvelopeStore {
  put(recipient: RelayRecipient, envelope: RelayEnvelope): "queued" | "acknowledged";
  receive(recipient: RelayRecipient): RelayEnvelope[];
  acknowledge(recipient: RelayRecipient, messageId: string): void;
  expire(): void;
}
const RELAY_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const RELAY_MAX_RECORDS = 256;
const relayId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_:.-]{1,160}$/.test(value);
function relayError(): never {
  throw new SocialError("E2EE_RELAY_REJECTED", 409);
}
function validateRelayEnvelope(recipient: RelayRecipient, envelope: RelayEnvelope, now: number) {
  const h = envelope?.header;
  if (
    !h ||
    Object.keys(envelope).sort().join(",") !==
      "ciphertext_b64,ephemeralKey,header,nonce_b64,signature" ||
    Object.keys(h).sort().join(",") !==
      "conversationId,counter,epoch,expiresAt,kind,membership,messageId,recipientDeviceId,senderDeviceId,version" ||
    h.version !== 1 ||
    !["pairwise", "sender-key"].includes(h.kind) ||
    ![h.conversationId, h.senderDeviceId, h.recipientDeviceId, h.messageId].every(relayId) ||
    h.recipientDeviceId !== recipient.deviceId ||
    !Number.isSafeInteger(h.expiresAt) ||
    h.expiresAt <= now ||
    h.expiresAt > now + RELAY_TTL_MS ||
    !Number.isSafeInteger(h.epoch) ||
    h.epoch < 1 ||
    !Number.isSafeInteger(h.counter) ||
    h.counter < 0 ||
    !/^[0-9a-f]{64}$/.test(h.membership) ||
    !/^[0-9a-f]{128}$/.test(envelope.signature) ||
    !/^(?:[0-9a-f]{32}|[0-9a-f]{64})$/.test(envelope.ephemeralKey) ||
    !/^[A-Za-z0-9+/]{32}$/.test(envelope.nonce_b64) ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.ciphertext_b64) ||
    envelope.ciphertext_b64.length < 24 ||
    envelope.ciphertext_b64.length > 11000
  )
    return relayError();
}
/** Only call with recipient identity verified by the API's server sign-in
 * context/device proof. This low-level class is not an authorization service. */
export class VolatileRelayEnvelopeStore implements RelayEnvelopeStore {
  private records = new Map<
    string,
    { recipient: RelayRecipient; envelope: RelayEnvelope; encoded: string }
  >();
  private acknowledged = new Map<string, { recipient: RelayRecipient; expiresAt: number }>();
  constructor(private clock: () => number = Date.now) {}
  private key(recipient: RelayRecipient, id: string) {
    if (!relayId(recipient.accountId) || !relayId(recipient.deviceId) || !relayId(id))
      return relayError();
    return JSON.stringify([recipient.accountId, recipient.deviceId, id]);
  }
  expire() {
    const now = this.clock();
    for (const [key, value] of this.records)
      if (value.envelope.header.expiresAt <= now) this.records.delete(key);
    for (const [key, value] of this.acknowledged)
      if (value.expiresAt <= now) this.acknowledged.delete(key);
  }
  put(recipient: RelayRecipient, envelope: RelayEnvelope): "queued" | "acknowledged" {
    this.expire();
    validateRelayEnvelope(recipient, envelope, this.clock());
    const h = envelope.header;
    const key = this.key(recipient, h.messageId);
    if (this.acknowledged.has(key)) return "acknowledged";
    const encoded = JSON.stringify(envelope),
      existing = this.records.get(key);
    if (existing) {
      if (existing.encoded !== encoded) return relayError();
      return "queued";
    }
    if (this.records.size + this.acknowledged.size >= RELAY_MAX_RECORDS)
      throw new SocialError("E2EE_RELAY_FULL", 429);
    this.records.set(key, {
      recipient: { ...recipient },
      envelope: structuredClone(envelope),
      encoded,
    });
    return "queued";
  }
  receive(recipient: RelayRecipient) {
    this.key(recipient, "validate");
    this.expire();
    return [...this.records.values()]
      .filter(
        (r) =>
          r.recipient.accountId === recipient.accountId &&
          r.recipient.deviceId === recipient.deviceId,
      )
      .map((r) => structuredClone(r.envelope));
  }
  acknowledge(recipient: RelayRecipient, messageId: string) {
    this.expire();
    const key = this.key(recipient, messageId),
      row = this.records.get(key);
    // Unknown and repeated ACKs are harmless; never create unbounded tombstones.
    if (!row) return;
    this.records.delete(key);
    this.acknowledged.set(key, {
      recipient: { ...recipient },
      expiresAt: row.envelope.header.expiresAt,
    });
  }
}

type DurableObjectStorageLike = {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string | string[]): Promise<boolean | number>;
  list<T = unknown>(options?: { prefix?: string }): Promise<Map<string, T>>;
  getAlarm(): Promise<number | null>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
  deleteAlarm(): Promise<void>;
};
type DurableObjectStateLike = { storage: DurableObjectStorageLike };
type StoredEnvelopeRow = {
  recipient: RelayRecipient;
  envelope: RelayEnvelope;
  encoded: string;
};
type StoredAckRow = {
  recipient: RelayRecipient;
  expiresAt: number;
};

/** Binding-only Durable Object scoped to one authenticated recipient device.
 * Stores pending ciphertext envelopes outside D1 for up to 14 days so offline
 * devices reliably receive messages across restarts, hard-deletes ciphertext
 * immediately upon valid recipient delivery ACK, and auto-purges expired items
 * via Durable Object alarms. Zero plaintext ever reaches this object. */
export class EphemeralMessageRelay {
  private fallback = new VolatileRelayEnvelopeStore();
  private recipient: RelayRecipient | undefined;
  private storage: DurableObjectStorageLike | undefined;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(ctx?: DurableObjectStateLike) {
    this.storage = ctx?.storage;
  }

  private serial<T>(action: () => Promise<T>): Promise<T> {
    const run = this.queue.catch(() => {}).then(action);
    this.queue = run;
    return run;
  }

  private async expireAndSchedule(now = Date.now()) {
    if (!this.storage) {
      this.fallback.expire();
      return;
    }
    const [envs, acks] = await Promise.all([
      this.storage.list<StoredEnvelopeRow>({ prefix: "env:" }),
      this.storage.list<StoredAckRow>({ prefix: "ack:" }),
    ]);
    const expiredKeys: string[] = [];
    let earliest: number | null = null;
    for (const [key, row] of envs) {
      const exp = row?.envelope?.header?.expiresAt ?? 0;
      if (exp <= now) expiredKeys.push(key);
      else if (earliest === null || exp < earliest) earliest = exp;
    }
    for (const [key, row] of acks) {
      const exp = row?.expiresAt ?? 0;
      if (exp <= now) expiredKeys.push(key);
      else if (earliest === null || exp < earliest) earliest = exp;
    }
    if (expiredKeys.length) await this.storage.delete(expiredKeys);
    if (earliest !== null) await this.storage.setAlarm(earliest);
    else await this.storage.deleteAlarm();
  }

  async alarm() {
    await this.serial(() => this.expireAndSchedule(Date.now()));
  }

  async fetch(request: Request): Promise<Response> {
    return this.serial(async () => {
      try {
        if (request.method !== "POST" || request.headers.get("content-type") !== "application/json")
          return new Response(null, { status: 405 });
        const raw = await request.text();
        if (raw.length > 16000) return new Response(null, { status: 413 });
        const command = JSON.parse(raw) as {
          action: string;
          recipient: RelayRecipient;
          envelope?: RelayEnvelope;
          messageId?: string;
        };
        const recipient = command.recipient;
        if (!recipient || !relayId(recipient.accountId) || !relayId(recipient.deviceId))
          return new Response(null, { status: 400 });

        if (this.storage && !this.recipient) {
          this.recipient = await this.storage.get<RelayRecipient>("meta:recipient");
        }
        if (
          this.recipient &&
          (this.recipient.accountId !== recipient.accountId ||
            this.recipient.deviceId !== recipient.deviceId)
        )
          return new Response(null, { status: 403 });
        if (!this.recipient) {
          this.recipient = { accountId: recipient.accountId, deviceId: recipient.deviceId };
          if (this.storage) await this.storage.put("meta:recipient", this.recipient);
        }

        if (!this.storage) {
          let result: unknown;
          if (command.action === "put" && command.envelope) {
            result = {
              status: this.fallback.put(recipient, command.envelope),
              volatile: true,
              offlineDelivery: false,
            };
          } else if (command.action === "receive")
            result = {
              envelopes: this.fallback.receive(recipient),
              volatile: true,
              offlineDelivery: false,
            };
          else if (command.action === "ack" && command.messageId) {
            this.fallback.acknowledge(recipient, command.messageId);
            result = { ok: true };
          } else return new Response(null, { status: 400 });
          return Response.json(result, { headers: { "cache-control": "no-store" } });
        }

        const now = Date.now();
        await this.expireAndSchedule(now);

        if (command.action === "put" && command.envelope) {
          validateRelayEnvelope(recipient, command.envelope, now);
          const id = command.envelope.header.messageId;
          const envKey = `env:${id}`;
          const ackKey = `ack:${id}`;
          if (await this.storage.get<StoredAckRow>(ackKey)) {
            return Response.json(
              {
                status: "acknowledged",
                volatile: false,
                offlineDelivery: true,
                ttlSeconds: RELAY_TTL_MS / 1000,
              },
              { headers: { "cache-control": "no-store" } },
            );
          }
          const encoded = JSON.stringify(command.envelope);
          const existing = await this.storage.get<StoredEnvelopeRow>(envKey);
          if (existing) {
            if (existing.encoded !== encoded) return relayError();
            return Response.json(
              {
                status: "queued",
                volatile: false,
                offlineDelivery: true,
                ttlSeconds: RELAY_TTL_MS / 1000,
              },
              { headers: { "cache-control": "no-store" } },
            );
          }
          const [envs, acks] = await Promise.all([
            this.storage.list({ prefix: "env:" }),
            this.storage.list({ prefix: "ack:" }),
          ]);
          if (envs.size + acks.size >= RELAY_MAX_RECORDS) {
            return Response.json(
              { error: "E2EE_RELAY_FULL" },
              { status: 429, headers: { "cache-control": "no-store" } },
            );
          }
          await this.storage.put<StoredEnvelopeRow>(envKey, {
            recipient: { ...recipient },
            envelope: structuredClone(command.envelope),
            encoded,
          });
          const currentAlarm = await this.storage.getAlarm();
          if (currentAlarm === null || command.envelope.header.expiresAt < currentAlarm) {
            await this.storage.setAlarm(command.envelope.header.expiresAt);
          }
          return Response.json(
            {
              status: "queued",
              volatile: false,
              offlineDelivery: true,
              ttlSeconds: RELAY_TTL_MS / 1000,
            },
            { headers: { "cache-control": "no-store" } },
          );
        }

        if (command.action === "receive") {
          const envs = await this.storage.list<StoredEnvelopeRow>({ prefix: "env:" });
          const envelopes: RelayEnvelope[] = [];
          for (const row of envs.values()) {
            if (
              row.recipient.accountId === recipient.accountId &&
              row.recipient.deviceId === recipient.deviceId &&
              row.envelope.header.expiresAt > now
            ) {
              envelopes.push(row.envelope);
            }
          }
          return Response.json(
            { envelopes, volatile: false, offlineDelivery: true },
            { headers: { "cache-control": "no-store" } },
          );
        }

        if (command.action === "ack" && command.messageId) {
          if (!relayId(command.messageId)) return relayError();
          const envKey = `env:${command.messageId}`;
          const row = await this.storage.get<StoredEnvelopeRow>(envKey);
          if (
            row &&
            row.recipient.accountId === recipient.accountId &&
            row.recipient.deviceId === recipient.deviceId
          ) {
            // Immediately hard-delete ciphertext from Durable Object storage upon recipient ACK.
            await this.storage.delete(envKey);
            await this.storage.put<StoredAckRow>(`ack:${command.messageId}`, {
              recipient: { ...recipient },
              expiresAt: row.envelope.header.expiresAt,
            });
            await this.expireAndSchedule(now);
          }
          return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
        }

        return new Response(null, { status: 400 });
      } catch (err) {
        if (err instanceof SocialError && err.status === 429) {
          return Response.json(
            { error: "E2EE_RELAY_FULL" },
            { status: 429, headers: { "cache-control": "no-store" } },
          );
        }
        // Do not log input, ciphertext, signatures, account IDs or raw exceptions.
        return Response.json(
          { error: "E2EE_RELAY_REJECTED" },
          { status: 409, headers: { "cache-control": "no-store" } },
        );
      }
    });
  }
}

export type E2eeRelayNamespace = {
  getByName(name: string): { fetch(request: Request): Promise<Response> };
};
type DeviceRow = {
  device_id: string;
  user_id: string;
  profile_id: string;
  identity_pub_key: string;
  signing_pub_key: string;
  signed_prekey: string;
  prekey_signature: string;
  prekey_expires_at: number;
};
const publicBundle = (d: DeviceRow): DeviceBundle => ({
  version: 1,
  accountId: d.user_id,
  deviceId: d.device_id,
  identityKey: d.identity_pub_key,
  signingKey: d.signing_pub_key,
  prekey: d.signed_prekey,
  expiresAt: d.prekey_expires_at,
  signature: d.prekey_signature,
});
export type E2eeGroupMetadata = {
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
async function e2eeMetadata(viewer: string, groupId: string): Promise<E2eeGroupMetadata> {
  const db = getD1();
  let group = await db
    .prepare(
      `SELECT g.* FROM e2ee_groups g JOIN e2ee_group_members m ON m.group_id=g.id WHERE g.id=? AND m.profile_id=?`,
    )
    .bind(opaqueId(groupId), viewer)
    .first<Omit<E2eeGroupMetadata, "membership" | "devices" | "members">>();
  if (!group) throw new SocialError("E2EE_MEMBERSHIP_REQUIRED", 403);
  if (
    group.kind === "public" &&
    !(await db
      .prepare("SELECT 1 FROM events WHERE id=? AND published=1")
      .bind(group.event_id)
      .first())
  )
    throw new SocialError("E2EE_EVENT_UNAVAILABLE", 404);
  const expired = await db
    .prepare(
      "UPDATE e2ee_devices SET revoked_at=? WHERE revoked_at IS NULL AND prekey_expires_at<=? AND profile_id IN (SELECT profile_id FROM e2ee_group_members WHERE group_id=?)",
    )
    .bind(Date.now(), Date.now(), groupId)
    .run();
  if (wroteRow(expired)) {
    const current = await db
      .prepare("SELECT epoch FROM e2ee_groups WHERE id=?")
      .bind(groupId)
      .first<{ epoch: number }>();
    if (!current) throw new SocialError("E2EE_MEMBERSHIP_REQUIRED", 403);
    group = { ...group, epoch: current.epoch };
  }
  const rows = await db
    .prepare(
      `SELECT p.id,p.name FROM e2ee_group_members m JOIN social_profiles p ON p.id=m.profile_id WHERE m.group_id=? AND p.status='active' ORDER BY p.id`,
    )
    .bind(groupId)
    .all<{ id: string; name: string }>();
  const blocked = await db
    .prepare(
      `SELECT 1 FROM social_blocks b JOIN e2ee_group_members m ON m.group_id=? WHERE (b.blocker_id=? AND b.blocked_id=m.profile_id) OR (b.blocked_id=? AND b.blocker_id=m.profile_id) LIMIT 1`,
    )
    .bind(groupId, viewer, viewer)
    .first();
  if (blocked) throw new SocialError("E2EE_MEMBERSHIP_REQUIRED", 403);
  const devices = await db
    .prepare(
      `SELECT d.* FROM e2ee_devices d JOIN e2ee_group_members m ON m.profile_id=d.profile_id JOIN social_profiles p ON p.id=d.profile_id WHERE m.group_id=? AND d.revoked_at IS NULL AND d.prekey_expires_at>? AND p.status='active' ORDER BY d.device_id LIMIT 101`,
    )
    .bind(groupId, Date.now())
    .all<DeviceRow>();
  const bundles = (devices.results ?? []).map((d) => ({
    ...publicBundle(d),
    profileId: d.profile_id,
  }));
  if (!bundles.length || bundles.length > 100) throw new SocialError("E2EE_DEVICE_LIMIT", 409);
  return {
    ...group,
    members: rows.results ?? [],
    devices: bundles,
    membership: membershipDigest(
      bundles.map((b) => ({ deviceId: b.deviceId, fingerprint: fingerprint(b) })),
    ),
  };
}
async function relayCommand(
  namespace: E2eeRelayNamespace,
  recipient: RelayRecipient,
  action: string,
  data: Record<string, unknown> = {},
) {
  const response = await namespace
    .getByName(JSON.stringify([recipient.accountId, recipient.deviceId]))
    .fetch(
      new Request("https://e2ee-relay.internal/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, recipient, ...data }),
      }),
    );
  if (!response.ok) throw new SocialError("E2EE_RELAY_UNAVAILABLE", 503);
  return (await response.json()) as { status?: string; envelopes?: RelayEnvelope[]; ok?: boolean };
}
/** Server sign-in account/profile MUST be supplied by the route, never input. */
export async function handleE2eeCommand(
  accountId: string,
  profileId: string,
  input: Record<string, unknown>,
  namespace: E2eeRelayNamespace,
) {
  try {
    const db = getD1();
    const active = await db
      .prepare(
        `SELECT id FROM social_profiles WHERE id=? AND account_user_id=? AND status='active'`,
      )
      .bind(profileId, accountId)
      .first();
    if (!active) throw new SocialError("E2EE_ACCESS_REQUIRED", 403);
    await socialLimit(profileId, "e2ee", 3000, 60);
    if (input.action === "register") {
      const bundle = verifyBundle(input.bundle as DeviceBundle);
      if (bundle.accountId !== accountId) throw new SocialError("E2EE_DEVICE_OWNER_REQUIRED", 403);
      await db
        .prepare(
          "UPDATE e2ee_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND prekey_expires_at<=?",
        )
        .bind(Date.now(), accountId, Date.now())
        .run();
      const prior = await db
        .prepare("SELECT * FROM e2ee_devices WHERE device_id=?")
        .bind(bundle.deviceId)
        .first<DeviceRow & { revoked_at: number | null }>();
      if (prior) {
        if (
          prior.user_id !== accountId ||
          prior.revoked_at !== null ||
          JSON.stringify(publicBundle(prior)) !== JSON.stringify(bundle)
        )
          throw new SocialError("E2EE_NEW_DEVICE_REQUIRED", 409);
      } else {
        const result = await db
          .prepare(
            `INSERT INTO e2ee_devices(device_id,user_id,profile_id,identity_pub_key,signing_pub_key,signed_prekey,prekey_signature,prekey_expires_at,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM social_profiles WHERE id=? AND account_user_id=? AND status='active')`,
          )
          .bind(
            bundle.deviceId,
            accountId,
            profileId,
            bundle.identityKey,
            bundle.signingKey,
            bundle.prekey,
            bundle.signature,
            bundle.expiresAt,
            Date.now(),
            profileId,
            accountId,
          )
          .run();
        if (!wroteRow(result)) throw new SocialError("E2EE_ACCESS_REQUIRED", 403);
      }
      return { ok: true };
    }
    const command = input as unknown as DeviceCommand;
    const device = await db
      .prepare("SELECT * FROM e2ee_devices WHERE device_id=? AND user_id=? AND revoked_at IS NULL")
      .bind(opaqueId(command.deviceId), accountId)
      .first<DeviceRow>();
    if (!device) throw new SocialError("E2EE_DEVICE_REQUIRED", 403);
    verifyDeviceCommand(publicBundle(device), command);
    const p = command.payload,
      recipient = { accountId, deviceId: device.device_id };
    if (command.action === "devices") {
      const rows = await db
        .prepare(
          "SELECT device_id,created_at,revoked_at,prekey_expires_at FROM e2ee_devices WHERE user_id=? ORDER BY created_at DESC LIMIT 100",
        )
        .bind(accountId)
        .all();
      return { devices: rows.results ?? [] };
    }
    if (command.action === "rooms") {
      const rooms = await db
        .prepare(
          "SELECT g.id,g.name,g.event_id FROM e2ee_groups g JOIN events e ON e.id=g.event_id WHERE g.kind='public' AND e.published=1 ORDER BY g.created_at DESC LIMIT 50",
        )
        .all();
      const events = await db
        .prepare("SELECT id,name FROM events WHERE published=1 ORDER BY date DESC LIMIT 50")
        .all();
      return { rooms: rooms.results ?? [], events: events.results ?? [] };
    }
    if (command.action === "join") {
      const groupId = opaqueId(p.groupId);
      const result = await db
        .prepare(
          `INSERT INTO e2ee_group_members(group_id,profile_id,joined_at) SELECT g.id,?,? FROM e2ee_groups g JOIN events e ON e.id=g.event_id WHERE g.id=? AND g.kind='public' AND e.published=1 ON CONFLICT(group_id,profile_id) DO NOTHING`,
        )
        .bind(profileId, Date.now(), groupId)
        .run();
      if (
        !wroteRow(result) &&
        !(await db
          .prepare(
            "SELECT 1 FROM e2ee_group_members m JOIN e2ee_groups g ON g.id=m.group_id WHERE m.group_id=? AND m.profile_id=? AND g.kind='public'",
          )
          .bind(groupId, profileId)
          .first())
      )
        throw new SocialError("E2EE_ROOM_UNAVAILABLE", 404);
      return { group: await e2eeMetadata(profileId, groupId) };
    }
    if (command.action === "list") {
      const groups = await db
        .prepare(
          "SELECT group_id FROM e2ee_group_members WHERE profile_id=? ORDER BY group_id LIMIT 50",
        )
        .bind(profileId)
        .all<{ group_id: string }>();
      const available: E2eeGroupMetadata[] = [];
      for (const g of groups.results ?? []) {
        try {
          available.push(await e2eeMetadata(profileId, g.group_id));
        } catch (error) {
          if (!(error instanceof SocialError) || ![403, 404].includes(error.status)) throw error;
        }
      }
      return { groups: available };
    }
    if (command.action === "create") {
      const groupId = opaqueId(p.id),
        name = textValue(p.name, 80),
        kind = String(p.kind);
      if (
        !name ||
        !["dm", "squad", "team", "public"].includes(kind) ||
        !Array.isArray(p.members) ||
        p.members.length > 25
      )
        throw new SocialError("E2EE_INVALID_GROUP");
      const memberIds = [...new Set([profileId, ...p.members.map(opaqueId)])].sort();
      if (
        (kind !== "public" && memberIds.length < 2) ||
        (kind === "dm" && memberIds.length !== 2) ||
        (kind === "public" && memberIds.length !== 1)
      )
        throw new SocialError("E2EE_INVALID_GROUP");
      for (const member of memberIds) if (member !== profileId) await peerAccess(profileId, member);
      const eventId = p.eventId == null ? null : opaqueId(p.eventId);
      if (kind === "public" && !eventId) throw new SocialError("E2EE_EVENT_REQUIRED");
      if (
        eventId &&
        !(await db
          .prepare("SELECT id FROM events WHERE id=? AND published=1")
          .bind(eventId)
          .first())
      )
        throw new SocialError("E2EE_EVENT_UNAVAILABLE", 404);
      const prior = await db
        .prepare("SELECT owner_profile_id FROM e2ee_groups WHERE id=?")
        .bind(groupId)
        .first<{ owner_profile_id: string }>();
      if (prior) {
        if (prior.owner_profile_id !== profileId) throw new SocialError("E2EE_GROUP_CONFLICT", 409);
        const saved = await e2eeMetadata(profileId, groupId);
        if (
          saved.name !== name ||
          saved.kind !== kind ||
          saved.event_id !== eventId ||
          JSON.stringify(saved.members.map((m) => m.id).sort()) !== JSON.stringify(memberIds)
        )
          throw new SocialError("E2EE_GROUP_CONFLICT", 409);
        return { group: saved };
      }
      const statements = [
        db
          .prepare(
            `INSERT INTO e2ee_groups(id,owner_profile_id,name,kind,event_id,created_at) VALUES(?,?,?,?,?,?)`,
          )
          .bind(groupId, profileId, name, kind, eventId, Date.now()),
        ...memberIds.map((member) =>
          db
            .prepare(`INSERT INTO e2ee_group_members(group_id,profile_id,joined_at) VALUES(?,?,?)`)
            .bind(groupId, member, Date.now()),
        ),
      ];
      await db.batch(statements);
      return { group: await e2eeMetadata(profileId, groupId) };
    }
    if (command.action === "metadata")
      return { group: await e2eeMetadata(profileId, opaqueId(p.groupId)) };
    if (command.action === "add") {
      const group = await e2eeMetadata(profileId, opaqueId(p.groupId)),
        member = opaqueId(p.profileId);
      if (group.owner_profile_id !== profileId || member === profileId)
        throw new SocialError("E2EE_OWNER_REQUIRED", 403);
      if (group.kind !== "squad" && group.kind !== "team")
        throw new SocialError("E2EE_INVALID_GROUP");
      if (group.members.some((m) => m.id === member)) return { group };
      if (group.members.length >= 25) throw new SocialError("E2EE_INVALID_GROUP");
      await peerAccess(profileId, member);
      const blocked = await db
        .prepare(
          `SELECT 1 FROM social_blocks b JOIN e2ee_group_members m ON m.group_id=? WHERE (b.blocker_id=? AND b.blocked_id=m.profile_id) OR (b.blocked_id=? AND b.blocker_id=m.profile_id) LIMIT 1`,
        )
        .bind(group.id, member, member)
        .first();
      if (blocked) throw new SocialError("E2EE_MEMBERSHIP_REQUIRED", 403);
      await db
        .prepare(
          `INSERT INTO e2ee_group_members(group_id,profile_id,joined_at) SELECT g.id,?,? FROM e2ee_groups g WHERE g.id=? AND g.owner_profile_id=? AND g.kind IN ('squad','team') ON CONFLICT(group_id,profile_id) DO NOTHING`,
        )
        .bind(member, Date.now(), group.id, profileId)
        .run();
      return { group: await e2eeMetadata(profileId, group.id) };
    }
    if (command.action === "remove") {
      const group = await e2eeMetadata(profileId, opaqueId(p.groupId)),
        member = opaqueId(p.profileId);
      if (group.owner_profile_id !== profileId || member === profileId)
        throw new SocialError("E2EE_OWNER_REQUIRED", 403);
      await db
        .prepare(
          `DELETE FROM e2ee_group_members WHERE group_id=? AND profile_id=? AND EXISTS(SELECT 1 FROM e2ee_groups WHERE id=? AND owner_profile_id=?)`,
        )
        .bind(group.id, member, group.id, profileId)
        .run();
      return { group: await e2eeMetadata(profileId, group.id) };
    }
    if (command.action === "revoke") {
      await db
        .prepare(
          "UPDATE e2ee_devices SET revoked_at=? WHERE device_id=? AND user_id=? AND revoked_at IS NULL",
        )
        .bind(Date.now(), opaqueId(p.deviceId), accountId)
        .run();
      return { ok: true };
    }
    if (command.action === "push") {
      const envelope = p.envelope as RelayEnvelope;
      if (!envelope?.header || envelope.header.senderDeviceId !== device.device_id)
        throw new SocialError("E2EE_SENDER_REQUIRED", 403);
      const group = await e2eeMetadata(profileId, envelope.header.conversationId);
      if (!group.devices.some((d) => d.deviceId === device.device_id))
        throw new SocialError("E2EE_DEVICE_REQUIRED", 403);
      if (group.epoch !== envelope.header.epoch || group.membership !== envelope.header.membership)
        throw new SocialError("E2EE_ROTATION_REQUIRED", 409);
      const target = group.devices.find((d) => d.deviceId === envelope.header.recipientDeviceId);
      if (!target) throw new SocialError("E2EE_RECIPIENT_REQUIRED", 403);
      return await relayCommand(
        namespace,
        { accountId: target.accountId, deviceId: target.deviceId },
        "put",
        { envelope },
      );
    }
    if (command.action === "pull") {
      const response = await relayCommand(namespace, recipient, "receive");
      const envelopes: RelayEnvelope[] = [];
      for (const envelope of response.envelopes ?? []) {
        try {
          const group = await e2eeMetadata(profileId, envelope.header.conversationId);
          if (
            group.epoch === envelope.header.epoch &&
            group.membership === envelope.header.membership &&
            group.devices.some((d) => d.deviceId === envelope.header.senderDeviceId)
          )
            envelopes.push(envelope);
          else
            await relayCommand(namespace, recipient, "ack", {
              messageId: envelope.header.messageId,
            });
        } catch (error) {
          if (!(error instanceof SocialError) || ![403, 404].includes(error.status)) throw error;
          await relayCommand(namespace, recipient, "ack", { messageId: envelope.header.messageId });
        }
      }
      return { envelopes };
    }
    if (command.action === "ack") {
      return await relayCommand(namespace, recipient, "ack", { messageId: opaqueId(p.messageId) });
    }
    throw new SocialError("E2EE_INVALID_ACTION");
  } catch (error) {
    if (error instanceof SocialError) throw error;
    // Never expose or log crypto input/provider response/error details.
    throw new SocialError("E2EE_REQUEST_REJECTED", 409);
  }
}

/** Explicit user-consented report of a single decrypted E2EE message to TNGO moderation.
 * Zero-access is preserved: only the exact excerpt the reporter explicitly confirms sharing
 * is ever submitted; all other conversation history remains strictly device-only. */
export async function reportEncryptedMessage(viewer: string, input: Record<string, unknown>) {
  const groupId = opaqueId(input.groupId),
    messageId = opaqueId(input.messageId),
    senderProfileId = opaqueId(input.targetId),
    reason = String(input.reason),
    excerpt = textValue(input.excerpt ?? "", 1200),
    note = textValue(input.details ?? "", 500);
  if (!(REPORT_REASONS as readonly string[]).includes(reason))
    throw new SocialError("INVALID_REASON");
  if (input.consent !== true || !excerpt) throw new SocialError("INVALID_INPUT");
  if (senderProfileId === viewer) throw new SocialError("INVALID_TARGET");
  const group = await e2eeMetadata(viewer, groupId);
  if (!group.members.some((m) => m.id === senderProfileId)) throw new SocialError("NOT_FOUND", 404);
  await socialLimit(viewer, "report", 20, 600);
  const reportId = id();
  const formatted = textValue(
    `[Encrypted message report | group:${group.id} | msg:${messageId}]\nReported message: ${excerpt}${note ? `\nReporter note: ${note}` : ""}`,
    2000,
  );
  await getD1()
    .prepare(
      "INSERT INTO social_reports(id,reporter_id,target_type,target_id,target_profile_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .bind(reportId, viewer, "profile", senderProfileId, senderProfileId, reason, formatted, now())
    .run();
  return { id: reportId, status: "Reported" };
}
