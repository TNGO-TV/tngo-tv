import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getMediaBucket } from "./storage";
import { id, now, socialLimit, visibleProfile } from "./social";
import { SocialError, textValue } from "../domain/social";
import { sanitiseStoryWebm } from "../domain/social-webm";
import { sanitiseStoryMp4 } from "../domain/social-mp4";
import { sha256Hex } from "./crypto";
import { parseStoryEdit, storyEdit, storyShapeAllowed } from "../domain/story-edit";
import { muxSigningKey, signMuxPlaybackToken, muxSignedHlsUrl } from "./mux-playback";

type Story = {
  id: string;
  profile_id: string;
  object_key: string;
  mux_asset_id: string | null;
  playback_id: string | null;
  caption: string;
  visibility: string;
  status: string;
  duration: number | null;
  source_width?: number | null;
  source_height?: number | null;
  edit?: string | null;
  created_at: string;
  expires_at: string | null;
  name?: string;
  error_code?: string;
  hit?: number;
  miss?: number;
  flipped?: number;
  saved?: number;
  mine?: string;
};
type MediaEnvironment = {
  MUX_TOKEN_ID?: string;
  MUX_TOKEN_SECRET?: string;
  TNGO_MEDIA_SOURCE_SIGNING_SECRET?: string;
};
export function muxSocialConfigured() {
  const e = env as unknown as MediaEnvironment;
  return !!(
    e.MUX_TOKEN_ID &&
    e.MUX_TOKEN_SECRET &&
    e.TNGO_MEDIA_SOURCE_SIGNING_SECRET &&
    muxSigningKey()
  );
}
export async function muxSocial(path: string, method = "GET", body?: unknown) {
  const e = env as unknown as MediaEnvironment;
  if (!e.MUX_TOKEN_ID || !e.MUX_TOKEN_SECRET)
    throw new SocialError("MUX_INGEST_NOT_CONFIGURED", 503);
  const response = await fetch("https://api.mux.com/video/v1/" + path, {
    method,
    headers: {
      authorization: "Basic " + btoa(e.MUX_TOKEN_ID + ":" + e.MUX_TOKEN_SECRET),
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (method === "DELETE" && response.status === 404) return null;
  if (!response.ok) throw new SocialError("MUX_UNAVAILABLE", 503);
  if (response.status === 204) return null;
  const result = (await response.json()) as { data: Record<string, unknown> };
  return result.data;
}
async function sourceSignature(storyId: string, expires: number) {
  const secret = (env as unknown as MediaEnvironment).TNGO_MEDIA_SOURCE_SIGNING_SECRET;
  if (!secret || secret.length < 32) throw new SocialError("MEDIA_SIGNING_NOT_CONFIGURED", 503);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`social-story\n${storyId}\n${expires}`),
  );
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function storySource(request: Request, storyId: string) {
  const url = new URL(request.url),
    expires = Number(url.searchParams.get("expires")),
    signature = url.searchParams.get("signature") ?? "";
  if (
    !Number.isSafeInteger(expires) ||
    expires < Date.now() / 1000 ||
    expires > Date.now() / 1000 + 3600 ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    throw new SocialError("NOT_FOUND", 404);
  const expected = await sourceSignature(storyId, expires);
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  if (diff) throw new SocialError("NOT_FOUND", 404);
  const story = await getD1()
    .prepare(
      "SELECT s.object_key FROM social_stories s JOIN social_profiles p ON p.id=s.profile_id WHERE s.id=? AND s.status IN ('processing','draft') AND p.status='active'",
    )
    .bind(storyId)
    .first<{ object_key: string }>();
  if (!story) throw new SocialError("NOT_FOUND", 404);
  const object = await getMediaBucket().get(story.object_key);
  if (!object) throw new SocialError("NOT_FOUND", 404);
  return new Response(object.body, {
    headers: {
      "content-type": story.object_key.endsWith(".mp4") ? "video/mp4" : "video/webm",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
export async function createStory(
  viewer: string,
  bytes: Uint8Array,
  origin: string,
  requestKey?: string,
) {
  if (!muxSocialConfigured()) throw new SocialError("MUX_INGEST_NOT_CONFIGURED", 503);
  if (requestKey !== undefined && !/^[A-Za-z0-9_-]{16,100}$/.test(requestKey))
    throw new SocialError("INVALID_REQUEST_KEY");
  const mp4 = bytes.length >= 8 && new TextDecoder().decode(bytes.subarray(4, 8)) === "ftyp",
    clean = mp4 ? sanitiseStoryMp4(bytes).bytes : sanitiseStoryWebm(bytes),
    hash = requestKey ? await sha256Hex(clean.buffer as ArrayBuffer) : null,
    storyId = id(),
    objectKey = `social/${viewer}/stories/${storyId}.${mp4 ? "mp4" : "webm"}`,
    at = now(),
    db = getD1();
  const previous = async () => {
    const row = await db
      .prepare(
        "SELECT id,status,error_code,source_sha256 FROM social_stories WHERE profile_id=? AND request_key=?",
      )
      .bind(viewer, requestKey!)
      .first<{ id: string; status: string; error_code: string | null; source_sha256: string }>();
    if (!row) throw new SocialError("STORY_UNAVAILABLE", 503);
    if (row.source_sha256 !== hash) throw new SocialError("REQUEST_CONFLICT", 409);
    return { id: row.id, status: row.status, error: row.error_code ?? undefined };
  };
  if (
    requestKey &&
    (await db
      .prepare("SELECT 1 FROM social_stories WHERE profile_id=? AND request_key=?")
      .bind(viewer, requestKey)
      .first())
  )
    return previous();
  await socialLimit(viewer, "story", 10, 600);
  if (requestKey) {
    const inserted = await db
      .prepare(
        "INSERT INTO social_stories(id,profile_id,object_key,created_at,request_key,source_sha256) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id",
      )
      .bind(storyId, viewer, objectKey, at, requestKey, hash)
      .first();
    if (!inserted) return previous();
  } else
    await db
      .prepare("INSERT INTO social_stories(id,profile_id,object_key,created_at) VALUES(?,?,?,?)")
      .bind(storyId, viewer, objectKey, at)
      .run();
  try {
    await getMediaBucket().put(objectKey, clean, {
      httpMetadata: { contentType: mp4 ? "video/mp4" : "video/webm" },
    });
  } catch (error) {
    await db
      .prepare(
        "UPDATE social_stories SET status='error',error_code='SOURCE_UPLOAD_FAILED' WHERE id=?",
      )
      .bind(storyId)
      .run();
    throw error;
  }
  const expires = Math.floor(Date.now() / 1000) + 3600,
    source = new URL("/api/social/story-source/" + storyId, origin);
  source.searchParams.set("expires", String(expires));
  source.searchParams.set("signature", await sourceSignature(storyId, expires));
  try {
    const asset = await muxSocial("assets", "POST", {
      inputs: [{ url: source.href }],
      playback_policies: ["signed"],
      video_quality: "basic",
      passthrough: storyId,
      meta: { external_id: storyId },
    });
    if (!asset || typeof asset.id !== "string" || !/^[A-Za-z0-9]{10,100}$/.test(asset.id))
      throw new SocialError("MUX_UNAVAILABLE", 503);
    await db
      .prepare("UPDATE social_stories SET mux_asset_id=? WHERE id=?")
      .bind(asset.id, storyId)
      .run();
    return { id: storyId, status: "processing" };
  } catch (e) {
    await db
      .prepare(
        "UPDATE social_stories SET status='error',error_code='INGEST_OUTCOME_UNKNOWN' WHERE id=?",
      )
      .bind(storyId)
      .run();
    throw e;
  }
}
export async function ownStory(viewer: string, storyId: string) {
  const row = await getD1()
    .prepare("SELECT * FROM social_stories WHERE id=? AND profile_id=?")
    .bind(storyId, viewer)
    .first<Story>();
  if (!row) throw new SocialError("NOT_FOUND", 404);
  return row;
}
export async function reconcileStory(viewer: string, storyId: string) {
  const story = await ownStory(viewer, storyId);
  if (story.status !== "processing" || !story.mux_asset_id)
    return {
      id: story.id,
      status: story.status,
      error: story.error_code,
      ...(story.status === "draft" && story.source_width
        ? { duration: story.duration, width: story.source_width, height: story.source_height }
        : {}),
    };
  const asset = await muxSocial("assets/" + encodeURIComponent(story.mux_asset_id));
  if (!asset) throw new SocialError("MUX_UNAVAILABLE", 503);
  if (asset.status === "errored") {
    await getD1()
      .prepare(
        "UPDATE social_stories SET status='error',error_code='VIDEO_PROCESSING_FAILED' WHERE id=? AND status='processing'",
      )
      .bind(storyId)
      .run();
    return { id: storyId, status: "error" };
  }
  if (asset.status !== "ready") return { id: storyId, status: "processing" };
  const duration = Number(asset.duration),
    tracks = Array.isArray(asset.tracks) ? (asset.tracks as Array<Record<string, unknown>>) : [],
    video = tracks.find((t) => t.type === "video"),
    w = Number(video?.max_width),
    h = Number(video?.max_height);
  const playback = Array.isArray(asset.playback_ids)
    ? (asset.playback_ids as Array<{ id: string; policy: string }>).find(
        (p) => p.policy === "signed",
      )
    : undefined;
  if (
    !(duration > 0 && duration <= 60) ||
    !video ||
    !storyShapeAllowed(w, h) ||
    !playback ||
    !/^[A-Za-z0-9]{10,80}$/.test(playback.id)
  ) {
    await getD1()
      .prepare(
        "UPDATE social_stories SET status='error',error_code='STORY_9_16_MAX_60_SECONDS' WHERE id=? AND status='processing'",
      )
      .bind(storyId)
      .run();
    await muxSocial("assets/" + encodeURIComponent(story.mux_asset_id), "DELETE");
    return { id: storyId, status: "error", error: "STORY_9_16_MAX_60_SECONDS" };
  }
  await getD1()
    .prepare(
      "UPDATE social_stories SET status='draft',playback_id=?,duration=?,source_width=?,source_height=? WHERE id=? AND status='processing'",
    )
    .bind(playback.id, duration, w, h, storyId)
    .run();
  return { id: storyId, status: "draft", duration, width: w, height: h };
}
export const visibleStory = `${visibleProfile} AND s.status='published' AND s.expires_at>? AND (s.visibility='public' OR s.profile_id=(SELECT id FROM viewer) OR EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=s.profile_id))`;
async function storyMedia(story: Story) {
  if (!story.playback_id) throw new SocialError("STORY_UNAVAILABLE", 503);
  const key = muxSigningKey();
  if (!key) throw new SocialError("MUX_PLAYBACK_NOT_CONFIGURED", 503);
  const at = Date.now(),
    edit = parseStoryEdit(story.edit);
  return {
    id: story.id,
    profile_id: story.profile_id,
    name: story.name,
    caption: story.caption,
    created_at: story.created_at,
    duration: edit ? Math.round((edit.end - edit.start) * 100) / 100 : story.duration,
    edit,
    hit: story.hit ?? 0,
    miss: story.miss ?? 0,
    flipped: story.flipped ?? 0,
    saved: story.saved ?? 0,
    mine: story.mine ?? null,
    poster: `https://image.mux.com/${story.playback_id}/thumbnail.webp?token=${encodeURIComponent(await signMuxPlaybackToken(story.playback_id, key, "t", at, undefined, 120))}`,
  };
}
const storySelect = `s.*,p.name,(SELECT count(*) FROM social_story_reactions WHERE story_id=s.id AND kind='hit') hit,(SELECT count(*) FROM social_story_reactions WHERE story_id=s.id AND kind='miss') miss,(SELECT kind FROM social_story_reactions WHERE story_id=s.id AND profile_id=(SELECT id FROM viewer) AND kind IN ('hit','miss')) mine,EXISTS(SELECT 1 FROM social_story_reactions WHERE story_id=s.id AND profile_id=(SELECT id FROM viewer) AND kind='flip') flipped,EXISTS(SELECT 1 FROM social_story_reactions WHERE story_id=s.id AND profile_id=(SELECT id FROM viewer) AND kind='bunker') saved`;
export async function visibleSocialStory(viewer: string, storyId: string) {
  const row = await getD1()
    .prepare(
      `WITH viewer AS(SELECT ? id) SELECT ${storySelect} FROM social_stories s JOIN social_profiles p ON p.id=s.profile_id WHERE s.id=? AND ${visibleStory}`,
    )
    .bind(viewer, storyId, now())
    .first<Story>();
  if (!row) throw new SocialError("NOT_FOUND", 404);
  return row;
}
export async function listSocialStories(viewer: string, mode = "discover", profile = "") {
  const result = await getD1()
    .prepare(
      `WITH viewer AS(SELECT ? id) SELECT ${storySelect} FROM social_stories s JOIN social_profiles p ON p.id=s.profile_id WHERE ${visibleStory}
 AND (?<>'following' OR s.profile_id=(SELECT id FROM viewer) OR EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=s.profile_id) OR EXISTS(SELECT 1 FROM social_story_reactions r JOIN social_follows f ON f.following_id=r.profile_id WHERE r.story_id=s.id AND r.kind='flip' AND f.follower_id=(SELECT id FROM viewer)))
 AND (?<>'bunker' OR EXISTS(SELECT 1 FROM social_story_reactions WHERE profile_id=(SELECT id FROM viewer) AND story_id=s.id AND kind='bunker'))
 AND (?='' OR s.profile_id=?) ORDER BY s.created_at DESC,s.id DESC LIMIT 24`,
    )
    .bind(viewer, now(), mode, mode, profile, profile)
    .all<Story>();
  return Promise.all((result.results ?? []).map(storyMedia));
}
export async function describeSocialStory(viewer: string, storyId: string) {
  return storyMedia(await visibleSocialStory(viewer, storyId));
}
export async function playSocialStory(viewer: string, storyId: string) {
  const story = await visibleSocialStory(viewer, storyId),
    key = muxSigningKey();
  if (!key || !story.playback_id) throw new SocialError("MUX_PLAYBACK_NOT_CONFIGURED", 503);
  await getD1()
    .prepare(
      "INSERT INTO social_story_views(story_id,profile_id,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING",
    )
    .bind(storyId, viewer, now())
    .run();
  return {
    ...(await storyMedia(story)),
    url: muxSignedHlsUrl(
      story.playback_id,
      await signMuxPlaybackToken(story.playback_id, key, "v", Date.now(), undefined, 120),
    ),
  };
}
export async function publishStory(
  viewer: string,
  storyId: string,
  input: Record<string, unknown>,
) {
  const story = await ownStory(viewer, storyId),
    caption = textValue(input.caption, 2200),
    visibility = input.visibility === "followers" ? "followers" : "public";
  // Stories stored before source sizes were recorded are already 9:16 and play whole.
  const edit =
      story.source_width && story.source_height && story.duration
        ? storyEdit(story.source_width, story.source_height, story.duration, input.edit)
        : input.edit == null
          ? null
          : (() => {
              throw new SocialError("STORY_EDIT_INVALID");
            })(),
    editText = edit ? JSON.stringify(edit) : null;
  if (
    story.status === "published" &&
    story.caption === caption &&
    story.visibility === visibility &&
    (story.edit ?? null) === editText
  )
    return { id: storyId, status: "published" };
  if (story.status !== "draft" || !story.playback_id || !story.duration)
    throw new SocialError("STORY_NOT_READY", 409);
  const at = now(),
    expires = new Date(Date.now() + 86400000).toISOString();
  await getD1()
    .prepare(
      "UPDATE social_stories SET status='published',caption=?,visibility=?,edit=?,published_at=?,expires_at=? WHERE id=? AND profile_id=? AND status='draft'",
    )
    .bind(caption, visibility, editText, at, expires, storyId, viewer)
    .run();
  const saved = await ownStory(viewer, storyId);
  if (
    saved.status !== "published" ||
    saved.caption !== caption ||
    saved.visibility !== visibility ||
    (saved.edit ?? null) !== editText
  )
    throw new SocialError("STORY_CONFLICT", 409);
  return { id: storyId, status: "published" };
}
