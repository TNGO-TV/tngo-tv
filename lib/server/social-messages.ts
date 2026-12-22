import { getD1 } from "../../db";
import { opaqueId, REPORT_REASONS, SocialError, textValue } from "../domain/social";
import { getSocialFlare, id, now, socialLimit } from "./social";
import { chatDetails } from "./chat";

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

/** The relay of the first encrypted chat, which nothing uses any more. It never
 * stored anything. Cloudflare still knows the class from migration
 * v1-e2ee-relay, and refuses a release that no longer exports it. */
export class EphemeralMessageRelay {
  async fetch() {
    return new Response(null, { status: 410 });
  }
}

/** Explicit user-consented report of a single decrypted chat message to TNGO moderation.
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
  const group = await chatDetails(viewer, groupId);
  if (!group.members.some((m) => m.id === senderProfileId)) throw new SocialError("NOT_FOUND", 404);
  await socialLimit(viewer, "report", 20, 600);
  const reportId = id();
  const formatted = textValue(
    `[Encrypted message report | chat:${group.id} | msg:${messageId}]\nReported message: ${excerpt}${note ? `\nReporter note: ${note}` : ""}`,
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
