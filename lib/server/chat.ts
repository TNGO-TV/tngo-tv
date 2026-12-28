import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { getD1 } from "../../db";
import { opaqueId, SocialError, textValue } from "../domain/social";
import {
  CHAT_COMMAND_DOMAIN,
  CHAT_KINDS,
  CHAT_MAX_DEVICES,
  CHAT_MAX_MEMBERS,
  CHAT_SUITE,
  type ChatDetails,
  type ChatDevice,
  type ChatKind,
  type ChatLogView,
  type ChatView,
  type OwnDevice,
} from "../domain/chat";
import { CHAT_KEY_PACKAGES } from "../domain/chat-client";
import { sendAlert } from "./alerts";
import type { ChatLogCommand, ChatLogNamespace } from "./chat-log";
import { wroteRow } from "./d1-changes";
import { socialLimit } from "./social";

/** Largest request: a change in a full public room, which carries its members' public keys. */
export const CHAT_REQUEST_LIMIT = 6 * 1024 * 1024;
const COMMAND_AGE_MS = 5 * 60 * 1000;
/** A device that hasn't been opened for this long no longer receives messages. */
const IDLE_MS = 90 * 24 * 60 * 60 * 1000;
const PUBLIC_KEY_BYTES = 1312;
const SIGNATURE_BYTES = 2420;
const MESSAGE_LIMIT = 96 * 1024;
const CHANGE_LIMIT = 2 * 1024 * 1024 - 4096;

type Payload = Record<string, unknown>;

function base64(value: unknown, max: number, min = 1): string {
  if (
    typeof value !== "string" ||
    value.length < min ||
    value.length > max ||
    value.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    throw new SocialError("CHAT_INVALID");
  return value;
}
const bytes = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function deviceId(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value))
    throw new SocialError("CHAT_INVALID");
  return value;
}
function deviceIds(value: unknown) {
  if (!Array.isArray(value) || value.length > CHAT_MAX_DEVICES)
    throw new SocialError("CHAT_INVALID");
  return [...new Set(value.map(deviceId))];
}
function whole(value: unknown, min = 0) {
  if (!Number.isSafeInteger(value) || (value as number) < min)
    throw new SocialError("CHAT_INVALID");
  return value as number;
}
/** An invitation key in the one allowed suite. Members check it in full. */
function keyPackage(value: unknown) {
  const text = base64(value, 24 * 1024, 4096);
  const head = bytes(text.slice(0, 12));
  // MLS 1.0, "key package", MLS 1.0, suite.
  const expected = [0, 1, 0, 5, 0, 1, ...CHAT_SUITE];
  if (!expected.every((byte, index) => head[index] === byte)) throw new SocialError("CHAT_SUITE");
  return text;
}

/** Checks that a request comes from the device it names. The signature is
 * ML-DSA-44, like everything else a device signs. */
function verified(publicKey: string, input: Payload, device: string) {
  const { signed, signature } = input;
  if (typeof signed !== "string" || signed.length > CHAT_REQUEST_LIMIT)
    throw new SocialError("CHAT_INVALID");
  const proof = bytes(base64(signature, Math.ceil(SIGNATURE_BYTES / 3) * 4 + 4));
  const message = new TextEncoder().encode(CHAT_COMMAND_DOMAIN + signed);
  if (proof.length !== SIGNATURE_BYTES || !ml_dsa44.verify(proof, message, bytes(publicKey)))
    throw new SocialError("CHAT_SIGNATURE", 403);
  const command = JSON.parse(signed) as {
    device?: unknown;
    at?: unknown;
    action?: unknown;
    payload?: unknown;
  };
  if (
    command.device !== device ||
    typeof command.at !== "number" ||
    typeof command.action !== "string" ||
    !command.payload ||
    typeof command.payload !== "object" ||
    Array.isArray(command.payload)
  )
    throw new SocialError("CHAT_INVALID");
  if (!(Math.abs(Date.now() - command.at) <= COMMAND_AGE_MS))
    throw new SocialError("CHAT_CLOCK", 409);
  return { action: command.action, payload: command.payload as Payload };
}

type ChatRow = {
  id: string;
  owner_profile_id: string | null;
  name: string;
  kind: ChatKind;
  event_id: string | null;
  generation: number;
};

/** The chat as its members should see it now, or 403/404. */
export async function chatDetails(viewer: string, chatId: unknown): Promise<ChatDetails> {
  const db = getD1(),
    id = opaqueId(chatId);
  const chat = await db
    .prepare(
      `SELECT c.id,c.owner_profile_id,c.name,c.kind,c.event_id,c.generation FROM chats c
 JOIN chat_members m ON m.chat_id=c.id AND m.profile_id=?
 WHERE c.id=? AND (c.kind<>'public' OR EXISTS(SELECT 1 FROM events WHERE id=c.event_id AND published=1))
 AND (c.kind='public' OR NOT EXISTS(SELECT 1 FROM social_blocks b JOIN chat_members o ON o.chat_id=c.id
  WHERE (b.blocker_id=m.profile_id AND b.blocked_id=o.profile_id) OR (b.blocked_id=m.profile_id AND b.blocker_id=o.profile_id)))`,
    )
    .bind(viewer, id)
    .first<ChatRow>();
  if (!chat) throw new SocialError("CHAT_MEMBERSHIP_REQUIRED", 403);
  const [members, devices] = await Promise.all([
    db
      .prepare(
        `SELECT p.id,p.name FROM chat_members m JOIN social_profiles p ON p.id=m.profile_id
 WHERE m.chat_id=? AND p.status='active' ORDER BY m.joined_at,p.id`,
      )
      .bind(id)
      .all<{ id: string; name: string }>(),
    db
      .prepare(
        `SELECT d.profile_id AS profile,d.id AS device FROM chat_devices d
 JOIN chat_members m ON m.profile_id=d.profile_id JOIN social_profiles p ON p.id=d.profile_id
 WHERE m.chat_id=? AND d.revoked_at IS NULL AND d.seen_at>? AND p.status='active'
 ORDER BY m.joined_at,d.created_at,d.id LIMIT ?`,
      )
      .bind(id, Date.now() - IDLE_MS, CHAT_MAX_DEVICES)
      .all<ChatDevice>(),
  ]);
  return {
    id: chat.id,
    name: chat.name,
    kind: chat.kind,
    eventId: chat.event_id,
    owner: chat.owner_profile_id ?? "",
    generation: chat.generation,
    members: members.results ?? [],
    devices: devices.results ?? [],
  };
}

async function ask<T extends object = Record<string, unknown>>(
  logs: ChatLogNamespace,
  chat: { id: string; generation: number },
  command: ChatLogCommand,
): Promise<T> {
  const response = await logs.getByName(chat.id + "." + chat.generation).fetch(
    new Request("https://chat-log.internal/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(command),
    }),
  );
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new SocialError(result.error ?? "CHAT_UNAVAILABLE", response.status);
  return result;
}

async function savePackages(device: string, payload: Payload) {
  const db = getD1();
  if (!Array.isArray(payload.one_time) || payload.one_time.length > CHAT_KEY_PACKAGES)
    throw new SocialError("CHAT_INVALID");
  const oneTime = payload.one_time.map(keyPackage),
    last = keyPackage(payload.last_resort),
    at = Date.now();
  const add = (body: string, lastResort: number) =>
    db
      .prepare(
        "INSERT INTO chat_key_packages(device_id,last_resort,body,created_at) VALUES(?,?,?,?)",
      )
      .bind(device, lastResort, body, at);
  await db.batch([
    db.prepare("DELETE FROM chat_key_packages WHERE device_id=? AND last_resort=1").bind(device),
    // Keys the device itself has wiped by now are of no use to anyone.
    db
      .prepare("DELETE FROM chat_key_packages WHERE device_id=? AND created_at<?")
      .bind(device, at - 80 * 24 * 60 * 60 * 1000),
    ...oneTime.map((body) => add(body, 0)),
    add(last, 1),
    // Never keep more than two full sets.
    db
      .prepare(
        `DELETE FROM chat_key_packages WHERE device_id=? AND last_resort=0 AND id NOT IN
 (SELECT id FROM chat_key_packages WHERE device_id=? AND last_resort=0 ORDER BY id DESC LIMIT ?)`,
      )
      .bind(device, device, CHAT_KEY_PACKAGES * 2),
  ]);
}

async function packagesLeft(device: string) {
  const row = await getD1()
    .prepare(
      `SELECT count(CASE WHEN last_resort=0 THEN 1 END) AS ready,
 max(CASE WHEN last_resort=1 THEN created_at END) AS renewed FROM chat_key_packages WHERE device_id=?`,
    )
    .bind(device)
    .first<{ ready: number; renewed: number | null }>();
  return { ready: row?.ready ?? 0, renewedAt: row?.renewed ?? 0 };
}

/** Hands out one invitation key for a device. Each is given out once, except
 * the last-resort key that keeps a device reachable when the others run out. */
async function claimPackage(device: string) {
  const db = getD1();
  const once = await db
    .prepare(
      `DELETE FROM chat_key_packages WHERE id=(SELECT id FROM chat_key_packages
 WHERE device_id=? AND last_resort=0 ORDER BY id LIMIT 1) RETURNING body`,
    )
    .bind(device)
    .first<{ body: string }>();
  if (once) return once.body;
  const last = await db
    .prepare("SELECT body FROM chat_key_packages WHERE device_id=? AND last_resort=1")
    .bind(device)
    .first<{ body: string }>();
  return last?.body ?? null;
}

async function register(profile: string, input: Payload) {
  const publicKey = base64(input.public_key, 1752, 1752);
  if (bytes(publicKey).length !== PUBLIC_KEY_BYTES) throw new SocialError("CHAT_INVALID");
  // A device's name is the hash of its key, so nobody can register another's.
  const device = bytesToHex(sha256(bytes(publicKey)));
  const { action, payload } = verified(publicKey, input, device);
  if (action !== "register" || payload.profile !== profile) throw new SocialError("CHAT_INVALID");
  const label = textValue(payload.label ?? "", 40),
    db = getD1(),
    at = Date.now();
  const known = await db
    .prepare("SELECT profile_id,revoked_at FROM chat_devices WHERE id=?")
    .bind(device)
    .first<{ profile_id: string; revoked_at: number | null }>();
  if (known && (known.profile_id !== profile || known.revoked_at !== null))
    throw new SocialError("CHAT_DEVICE_REVOKED", 403);
  if (known)
    await db
      .prepare("UPDATE chat_devices SET seen_at=?,label=? WHERE id=?")
      .bind(at, label, device)
      .run();
  else {
    // The oldest unused devices make room, so a tenth phone is never locked out.
    await db
      .prepare(
        "UPDATE chat_devices SET revoked_at=? WHERE profile_id=? AND revoked_at IS NULL AND seen_at<?",
      )
      .bind(at, profile, at - IDLE_MS)
      .run();
    await db
      .prepare(
        "INSERT INTO chat_devices(id,profile_id,public_key,label,created_at,seen_at) VALUES(?,?,?,?,?,?)",
      )
      .bind(device, profile, publicKey, label, at, at)
      .run()
      .catch((error: unknown) => {
        if (String(error).includes("CHAT_DEVICE_LIMIT"))
          throw new SocialError("CHAT_DEVICE_LIMIT", 409);
        throw error;
      });
  }
  await savePackages(device, payload);
  return { device };
}

async function ownDevices(profile: string): Promise<OwnDevice[]> {
  const rows = await getD1()
    .prepare(
      `SELECT id,label,created_at AS createdAt,seen_at AS seenAt FROM chat_devices
 WHERE profile_id=? AND revoked_at IS NULL ORDER BY seen_at DESC`,
    )
    .bind(profile)
    .all<OwnDevice>();
  return rows.results ?? [];
}

const SYNC_DEFAULT_LIMIT = 100;
const SYNC_MAX_LIMIT = 100;
const SYNC_CONCURRENCY = 4;
const SYNC_DEFAULT_MAX_BYTES = 1_500_000;
const SYNC_MIN_BYTES = 64 * 1024;
const SYNC_MAX_BYTES = 2 * 1024 * 1024;

type SyncCursor = { joinedAt: number; chatId: string };

function parseSyncCursor(raw: unknown): SyncCursor | null {
  if (raw == null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new SocialError("CHAT_INVALID");
  const obj = raw as Record<string, unknown>;
  return { joinedAt: whole(obj.joinedAt), chatId: opaqueId(obj.chatId) };
}

const wireBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

// Never split an encrypted entry. Catch up the earlier generation before the current one.
function fitPrefix(view: ChatView, budget: number) {
  const logs = view.previous ? [view.previous, view.log] : [view.log];
  const batches = logs.map((log) => log.entries);
  for (const log of logs) log.entries = [];
  let left = budget - wireBytes(view) - 2;
  if (left < 0) return false;
  for (const [index, log] of logs.entries()) {
    const entries = batches[index];
    for (const entry of entries) {
      left -= wireBytes(entry) + (log.entries.length ? 1 : 0);
      if (left < 0) {
        log.more = true;
        return log.entries.length > 0;
      }
      log.entries.push(entry);
    }
    if (log.more) return true;
  }
  return true;
}

/** Everything a device needs to catch up, paginated cleanly with bounded work and byte caps. */
async function sync(profile: string, device: string, payload: Payload, logs: ChatLogNamespace) {
  const db = getD1(),
    at = Date.now();
  const places = new Map<string, number>();
  if (!Array.isArray(payload.places) || payload.places.length > 2000)
    throw new SocialError("CHAT_INVALID");
  for (const place of payload.places as Payload[])
    places.set(opaqueId(place.chat) + "." + whole(place.generation, 1), whole(place.after));
  const cursor = parseSyncCursor(payload.cursor);
  const limit =
    payload.limit === undefined
      ? SYNC_DEFAULT_LIMIT
      : Math.min(SYNC_MAX_LIMIT, Math.max(1, whole(payload.limit, 1)));
  const maxBytes =
    payload.maxBytes === undefined
      ? SYNC_DEFAULT_MAX_BYTES
      : Math.min(SYNC_MAX_BYTES, Math.max(SYNC_MIN_BYTES, whole(payload.maxBytes, 1)));

  // Once an hour is enough to know a device is still in use.
  await db
    .prepare("UPDATE chat_devices SET seen_at=? WHERE id=? AND seen_at<?")
    .bind(at, device, at - 60 * 60 * 1000)
    .run();
  // A focused retry uses the identical membership checks. Never infer removal from
  // an omission in a moving index or from a log transport error.
  const v2 = payload.version === 2;
  let focus: string[] | undefined;
  if (payload.focus !== undefined) {
    if (!v2 || !Array.isArray(payload.focus) || !payload.focus.length || payload.focus.length > 20)
      throw new SocialError("CHAT_INVALID");
    focus = Array.from(new Set(payload.focus.map((id) => opaqueId(id))))
      .sort()
      .reverse();
  }
  const membershipRows = focus
    ? {
        results: focus
          .filter((id) => !cursor || id < cursor.chatId)
          .map((chat_id) => ({ chat_id, joined_at: 0 })),
      }
    : cursor
      ? await db
          .prepare(
            `SELECT chat_id, joined_at FROM chat_members
           WHERE profile_id=? AND (joined_at < ? OR (joined_at = ? AND chat_id < ?))
           ORDER BY joined_at DESC, chat_id DESC LIMIT ?`,
          )
          .bind(profile, cursor.joinedAt, cursor.joinedAt, cursor.chatId, limit + 1)
          .all<{ chat_id: string; joined_at: number }>()
      : await db
          .prepare(
            `SELECT chat_id, joined_at FROM chat_members
           WHERE profile_id=? ORDER BY joined_at DESC, chat_id DESC LIMIT ?`,
          )
          .bind(profile, limit + 1)
          .all<{ chat_id: string; joined_at: number }>();

  const fetched = membershipRows.results ?? [];
  const hasMoreRows = fetched.length > limit;
  const pageRows = hasMoreRows ? fetched.slice(0, limit) : fetched;

  const chats: ChatView[] = [];
  const closed: string[] = [];
  const unavailable: string[] = [];
  const common = {
    version: 2,
    devices: await ownDevices(profile),
    packages: await packagesLeft(device),
  };
  // Reserve the entire envelope including a maximal ASCII cursor and array separators.
  let bytesUsed = wireBytes({
    ...common,
    chats,
    closed,
    unavailable,
    hasMore: false,
    snapshotComplete: false,
    nextCursor: { joinedAt: Number.MAX_SAFE_INTEGER, chatId: "x".repeat(200) },
  });
  if (bytesUsed >= maxBytes) throw new SocialError("CHAT_SYNC_TOO_LARGE", 413);
  let lastCursor: SyncCursor | null = null;
  let truncatedByBytes = false;

  for (let start = 0; start < pageRows.length && !truncatedByBytes; start += SYNC_CONCURRENCY) {
    const chunk = pageRows.slice(start, start + SYNC_CONCURRENCY);
    const resolved = await Promise.all(
      chunk.map(async (row) => {
        try {
          const chat = await chatDetails(profile, row.chat_id);
          try {
            const after = places.get(chat.id + "." + chat.generation) ?? null;
            const log = await ask<ChatLogView>(logs, chat, { action: "read", device, after });
            // A device still on the encryption before this one first reads what is
            // left there, so moving a chat to a newer standard loses nothing.
            const before = places.get(chat.id + "." + (chat.generation - 1));
            const previous =
              before === undefined
                ? null
                : await ask<ChatLogView>(
                    logs,
                    { id: chat.id, generation: chat.generation - 1 },
                    { action: "read", device, after: before },
                  );
            return { row, view: { ...chat, log, previous } as ChatView, denied: false };
          } catch (error) {
            if (!v2) throw error;
            return { row, view: null, denied: false };
          }
        } catch (error) {
          // One chat being closed to us must not hold up the others.
          if (error instanceof SocialError && error.code === "CHAT_MEMBERSHIP_REQUIRED") {
            return { row, view: null, denied: true };
          }
          throw error;
        }
      }),
    );
    for (const item of resolved) {
      let view = item.view;
      const left = maxBytes - bytesUsed - 1;
      let bytes = wireBytes(view ?? item.row.chat_id);
      if (view && bytes > left && !lastCursor) {
        if (!fitPrefix(view, left)) {
          if (!v2) throw new SocialError("CHAT_SYNC_TOO_LARGE", 413);
          view = null;
        }
        bytes = wireBytes(view ?? item.row.chat_id);
      }
      if (bytes > left) {
        if (!lastCursor) throw new SocialError("CHAT_SYNC_TOO_LARGE", 413);
        truncatedByBytes = true;
        break;
      }
      bytesUsed += bytes + 1;
      if (view) chats.push(view);
      else (item.denied ? closed : unavailable).push(item.row.chat_id);
      lastCursor = { joinedAt: item.row.joined_at, chatId: item.row.chat_id };
    }
  }

  const hasMore = truncatedByBytes || hasMoreRows;
  const nextCursor = hasMore ? lastCursor : null;
  if (
    !common.devices.some((known) => known.id === device) ||
    !(await db
      .prepare(
        "SELECT 1 AS active FROM chat_devices WHERE id=? AND profile_id=? AND revoked_at IS NULL",
      )
      .bind(device, profile)
      .first())
  )
    throw new SocialError("CHAT_DEVICE_REVOKED", 403);
  return {
    ...common,
    chats,
    closed,
    unavailable,
    hasMore,
    nextCursor,
    snapshotComplete: !focus && !hasMore && !unavailable.length,
  };
}

function canonicalDmId(a: string, b: string) {
  const pair = [a, b].sort().join("\0");
  return "dm_" + bytesToHex(sha256(new TextEncoder().encode("tngo-dm-v1\0" + pair))).slice(0, 32);
}

async function create(profile: string, payload: Payload) {
  const db = getD1(),
    requestedId = opaqueId(payload.id),
    name = textValue(payload.name, 80),
    kind = payload.kind as ChatKind;
  if (
    !name ||
    !CHAT_KINDS.includes(kind) ||
    !Array.isArray(payload.members) ||
    payload.members.length >= CHAT_MAX_MEMBERS
  )
    throw new SocialError("CHAT_INVALID");
  const others = [...new Set(payload.members.map(opaqueId))].filter((member) => member !== profile);
  const count = others.length;
  if (kind === "public" ? count !== 0 : kind === "dm" ? count !== 1 : count < 1)
    throw new SocialError("CHAT_INVALID");
  const eventId = payload.eventId == null ? null : opaqueId(payload.eventId);
  if (kind === "public" && !eventId) throw new SocialError("CHAT_EVENT_REQUIRED");
  if (
    eventId &&
    !(await db.prepare("SELECT 1 FROM events WHERE id=? AND published=1").bind(eventId).first())
  )
    throw new SocialError("CHAT_EVENT_UNAVAILABLE", 404);
  const findExisting = () =>
    kind === "dm"
      ? db
          .prepare(
            `SELECT c.id FROM chats c JOIN chat_members a ON a.chat_id=c.id AND a.profile_id=?
 JOIN chat_members b ON b.chat_id=c.id AND b.profile_id=? WHERE c.kind='dm' ORDER BY c.created_at LIMIT 1`,
          )
          .bind(profile, others[0])
          .first<{ id: string }>()
      : kind === "public"
        ? db
            .prepare("SELECT id FROM chats WHERE kind='public' AND event_id=?")
            .bind(eventId)
            .first<{ id: string }>()
        : db
            .prepare("SELECT id FROM chats WHERE id=? AND owner_profile_id=?")
            .bind(requestedId, profile)
            .first<{ id: string }>();

  // Two people share one direct chat and an event has one room, whoever starts it.
  const existing = await findExisting();
  if (existing) {
    if (kind === "public") return join(profile, existing.id);
    return { chat: await chatDetails(profile, existing.id) };
  }
  // Canonical deterministic ID for new DMs guarantees concurrent initiators converge on one row.
  const id = kind === "dm" ? canonicalDmId(profile, others[0]) : requestedId;
  const at = Date.now();
  const dmConflict = kind === "dm" ? " ON CONFLICT(id) DO NOTHING" : "";
  const memberConflict = kind === "dm" ? " ON CONFLICT(chat_id,profile_id) DO NOTHING" : "";
  const member = (who: string) =>
    db
      .prepare(
        `INSERT INTO chat_members(chat_id,profile_id,joined_at) VALUES(?,?,?)${memberConflict}`,
      )
      .bind(id, who, at);
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO chats(id,owner_profile_id,name,kind,event_id,renewed_at,created_at) VALUES(?,?,?,?,?,?,?)${dmConflict}`,
        )
        .bind(id, kind === "public" ? null : profile, name, kind, eventId, at, at),
      member(profile),
      ...others.map(member),
    ]);
  } catch (error) {
    if (String(error).includes("CHAT_MEMBER_ACCESS_REQUIRED"))
      throw new SocialError("MESSAGE_ACCESS_REQUIRED", 404);
    // Concurrent DM or public room creation raced: converge onto the committed winner.
    if (kind === "dm" || kind === "public") {
      const winner = await findExisting();
      if (winner) {
        if (kind === "public") return join(profile, winner.id);
        return { chat: await chatDetails(profile, winner.id) };
      }
    }
    throw new SocialError("CHAT_CONFLICT", 409);
  }
  return { chat: await chatDetails(profile, id) };
}

async function join(profile: string, chatId: unknown) {
  const id = opaqueId(chatId);
  await getD1()
    .prepare(
      `INSERT INTO chat_members(chat_id,profile_id,joined_at) SELECT c.id,?,? FROM chats c
 JOIN events e ON e.id=c.event_id WHERE c.id=? AND c.kind='public' AND e.published=1
 ON CONFLICT(chat_id,profile_id) DO NOTHING`,
    )
    .bind(profile, Date.now(), id)
    .run();
  const chat = await chatDetails(profile, id);
  if (chat.kind !== "public") throw new SocialError("CHAT_ROOM_UNAVAILABLE", 404);
  return { chat };
}

async function rooms() {
  const db = getD1();
  const [open, events] = await Promise.all([
    db
      .prepare(
        `SELECT c.id,c.name,c.event_id AS eventId FROM chats c JOIN events e ON e.id=c.event_id
 WHERE c.kind='public' AND e.published=1 ORDER BY c.created_at DESC LIMIT 50`,
      )
      .all<{ id: string; name: string; eventId: string }>(),
    db
      .prepare("SELECT id,name FROM events WHERE published=1 ORDER BY date DESC LIMIT 50")
      .all<{ id: string; name: string }>(),
  ]);
  return { rooms: open.results ?? [], events: events.results ?? [] };
}

function ownedGroup(profile: string, chat: ChatDetails) {
  if (chat.owner !== profile) throw new SocialError("CHAT_OWNER_REQUIRED", 403);
  if (chat.kind !== "squad" && chat.kind !== "team") throw new SocialError("CHAT_INVALID");
}

async function addMember(profile: string, payload: Payload) {
  const chat = await chatDetails(profile, payload.chat),
    member = opaqueId(payload.profile);
  ownedGroup(profile, chat);
  if (chat.members.some((known) => known.id === member)) return { chat };
  if (chat.members.length >= CHAT_MAX_MEMBERS) throw new SocialError("CHAT_FULL", 409);
  const inserted = await getD1()
    .prepare(
      `INSERT INTO chat_members(chat_id,profile_id,joined_at)
       SELECT ?,?,?
       WHERE (SELECT COUNT(*) FROM chat_members WHERE chat_id=?) < ?
         AND NOT EXISTS(
           SELECT 1 FROM social_blocks b JOIN chat_members m ON m.chat_id=?
           WHERE (b.blocker_id=? AND b.blocked_id=m.profile_id)
              OR (b.blocked_id=? AND b.blocker_id=m.profile_id)
         )
       ON CONFLICT(chat_id,profile_id) DO NOTHING`,
    )
    .bind(chat.id, member, Date.now(), chat.id, CHAT_MAX_MEMBERS, chat.id, member, member)
    .run()
    .catch((error: unknown) => {
      if (String(error).includes("CHAT_MEMBER_ACCESS_REQUIRED"))
        throw new SocialError("MESSAGE_ACCESS_REQUIRED", 404);
      throw error;
    });
  const next = await chatDetails(profile, chat.id);
  if (next.members.some((known) => known.id === member)) return { chat: next };
  if (!wroteRow(inserted) && next.members.length >= CHAT_MAX_MEMBERS) {
    throw new SocialError("CHAT_FULL", 409);
  }
  throw new SocialError("MESSAGE_ACCESS_REQUIRED", 404);
}

/** Deletes a chat and its stored log, earlier generations included. The log
 * goes first: once the row is gone, nothing points at it any more. */
async function endChat(
  { id, generation }: Pick<ChatRow, "id" | "generation">,
  logs: ChatLogNamespace,
) {
  for (let each = 1; each <= generation; each++)
    await ask(logs, { id, generation: each }, { action: "erase" });
  await getD1().prepare("DELETE FROM chats WHERE id=?").bind(id).run();
}

async function removeMember(profile: string, payload: Payload, logs: ChatLogNamespace) {
  const chat = await chatDetails(profile, payload.chat),
    member = payload.profile === undefined ? profile : opaqueId(payload.profile);
  if (member === profile) {
    // Leaving. An owner's group ends with them, a direct chat for both.
    if (chat.kind !== "public" && (chat.owner === profile || chat.kind === "dm")) {
      await endChat(chat, logs);
      return { ok: true };
    }
  } else ownedGroup(profile, chat);
  await getD1()
    .prepare("DELETE FROM chat_members WHERE chat_id=? AND profile_id=?")
    .bind(chat.id, member)
    .run();
  return member === profile ? { ok: true } : { chat: await chatDetails(profile, chat.id) };
}

/** Everything the server keeps for one person's chats. As when they leave, the
 * groups they own end with them, and so do their direct chats. */
export async function eraseChats(profile: string, logs?: ChatLogNamespace) {
  const db = getD1();
  const chats = await db
    .prepare(
      `SELECT id,generation FROM chats c WHERE owner_profile_id=? OR (kind='dm'
 AND EXISTS(SELECT 1 FROM chat_members WHERE chat_id=c.id AND profile_id=?))`,
    )
    .bind(profile, profile)
    .all<{ id: string; generation: number }>();
  for (const chat of chats.results ?? []) {
    if (!logs) throw new SocialError("CHAT_UNAVAILABLE", 503);
    await endChat(chat, logs);
  }
  await db.batch([
    db.prepare("DELETE FROM chat_members WHERE profile_id=?").bind(profile),
    db.prepare("DELETE FROM chat_devices WHERE profile_id=?").bind(profile),
  ]);
}

/** Moves a chat to fresh encryption. Messages stay on people's devices. Used to
 * repair a chat nobody can follow any more, and to move to a newer standard. */
async function renew(profile: string, payload: Payload) {
  const chat = await chatDetails(profile, payload.chat),
    from = whole(payload.generation, 1);
  if (chat.generation !== from) return { chat };
  await socialLimit(profile, "chat-renew", 10, 3600);
  const at = Date.now();
  const result = await getD1()
    .prepare(
      "UPDATE chats SET generation=generation+1,renewed_at=? WHERE id=? AND generation=? AND (renewed_at<? OR created_at>?)",
    )
    .bind(at, chat.id, from, at - 10 * 60 * 1000, at - 10 * 60 * 1000)
    .run();
  if (!wroteRow(result)) throw new SocialError("CHAT_RENEWED_RECENTLY", 429);
  return { chat: await chatDetails(profile, chat.id) };
}

/** The chat, if the device is working on the version of it that is current. */
async function current(profile: string, payload: Payload) {
  const chat = await chatDetails(profile, payload.chat);
  if (whole(payload.generation, 1) !== chat.generation) throw new SocialError("CHAT_MOVED_ON", 409);
  return chat;
}

async function change(profile: string, device: string, payload: Payload, logs: ChatLogNamespace) {
  const chat = await current(profile, payload),
    added = deviceIds(payload.added),
    removed = deviceIds(payload.removed),
    joining = payload.joining === true;
  const allowed = new Map(chat.devices.map((known) => [known.device, known.profile]));
  if (!allowed.has(device)) throw new SocialError("CHAT_FULL", 409);
  if (joining && (added.length || removed.length)) throw new SocialError("CHAT_INVALID");
  if (!added.every((id) => allowed.has(id))) throw new SocialError("CHAT_MOVED_ON", 409);
  // The same rule every member's device applies. The server's copy only guards
  // delivery; it can't approve what the devices refuse.
  if (chat.owner !== profile && !removed.every((id) => (allowed.get(id) ?? profile) === profile))
    throw new SocialError("CHAT_OWNER_REQUIRED", 403);
  return ask(logs, chat, {
    action: "change",
    device,
    epoch: whole(payload.epoch),
    body: base64(payload.change, CHANGE_LIMIT),
    info: base64(payload.info, CHANGE_LIMIT),
    welcome: payload.welcome == null ? null : base64(payload.welcome, CHANGE_LIMIT),
    added,
    removed,
    joining,
  });
}

function devicesOfOthers(chat: ChatDetails, profile: string) {
  const others = new Map<string, string[]>();
  for (const known of chat.devices)
    if (known.profile !== profile)
      others.set(known.profile, [...(others.get(known.profile) ?? []), known.device]);
  return [...others].map(([profile, devices]) => ({ profile, devices }));
}

async function claim(profile: string, payload: Payload) {
  const chat = await current(profile, payload),
    wanted = deviceIds(payload.devices);
  await socialLimit(profile, "chat-claim", 300, 3600);
  const found = [];
  for (const known of chat.devices.filter(({ device }) => wanted.includes(device))) {
    const body = await claimPackage(known.device);
    if (body) found.push({ ...known, key_package: body });
  }
  return { packages: found };
}

/** `profile` comes from the signed-in account, never from the request. */
export async function handleChatCommand(
  profile: string,
  input: Payload,
  logs: ChatLogNamespace,
): Promise<Record<string, unknown>> {
  try {
    await socialLimit(profile, "chat", 3000, 60);
    if (input.public_key !== undefined) {
      await socialLimit(profile, "chat-register", 30, 3600);
      return await register(profile, input);
    }
    const device = deviceId(input.device);
    const row = await getD1()
      .prepare(
        "SELECT public_key FROM chat_devices WHERE id=? AND profile_id=? AND revoked_at IS NULL",
      )
      .bind(device, profile)
      .first<{ public_key: string }>();
    if (!row) throw new SocialError("CHAT_DEVICE_REQUIRED", 403);
    const { action, payload } = verified(row.public_key, input, device);
    switch (action) {
      case "sync":
        return await sync(profile, device, payload, logs);
      case "rooms":
        return await rooms();
      case "packages":
        await savePackages(device, payload);
        return { ok: true };
      case "create":
        return await create(profile, payload);
      case "join":
        return await join(profile, payload.chat);
      case "add":
        return await addMember(profile, payload);
      case "remove":
        return await removeMember(profile, payload, logs);
      case "renew":
        return await renew(profile, payload);
      case "revoke":
        await getD1()
          .prepare(
            "UPDATE chat_devices SET revoked_at=? WHERE id=? AND profile_id=? AND revoked_at IS NULL",
          )
          .bind(Date.now(), deviceId(payload.device), profile)
          .run();
        return { ok: true };
      case "claim":
        return await claim(profile, payload);
      case "info":
        return await ask(logs, await current(profile, payload), { action: "info", device });
      case "message": {
        const chat = await current(profile, payload);
        await socialLimit(profile, "chat-message", 600, 600);
        // An event room can hold hundreds of strangers, so it alerts nobody.
        const others = chat.kind === "public" ? [] : devicesOfOthers(chat, profile);
        const { alert = [], ...sent } = await ask<{ seq: number; alert?: string[] }>(logs, chat, {
          action: "message",
          device,
          epoch: whole(payload.epoch),
          id: opaqueId(payload.id),
          body: base64(payload.body, MESSAGE_LIMIT),
          others,
        });
        for (const member of alert) sendAlert(member, "message");
        return sent;
      }
      case "change":
        return await change(profile, device, payload, logs);
      default:
        throw new SocialError("CHAT_INVALID");
    }
  } catch (error) {
    if (error instanceof SocialError) throw error;
    // Details could name members or devices, so they stay out of logs and replies.
    throw new SocialError("CHAT_UNAVAILABLE", 503);
  }
}
