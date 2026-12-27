import { env, waitUntil } from "cloudflare:workers";
import { getD1 } from "../../db";
import { SocialError } from "../domain/social";
import { logError } from "./log";

/** Alerts on a locked phone. Each platform is off until its own keys are set. */
type AlertSettings = {
  TNGO_ALERTS_ANDROID_ACCOUNT?: string;
  TNGO_ALERTS_IOS_KEY?: string;
  TNGO_ALERTS_IOS_KEY_ID?: string;
  TNGO_ALERTS_IOS_TEAM_ID?: string;
};
type Platform = "ios" | "android";
type Phone = { id: string; platform: Platform; token: string };
const APP = "tv.tngo.app";
const PHONES = 5;
/** Chat alerts all say the same, so a newer one takes the place of the last. */
const replaced = (kind: string) => kind === "message";
const encoder = new TextEncoder();

/** No name and no message text: the words pass through Apple or Google and show on a locked screen. */
const words: Record<string, string> = {
  follow: "You have a new follower.",
  hit: "Your post got a Hit.",
  miss: "Your post got a Miss.",
  flip: "Someone flipped your post.",
  comment: "You have a new comment.",
  reply: "Someone replied to your comment.",
  message: "You have a new message.",
};

export function alertPlatforms() {
  const set = env as unknown as AlertSettings;
  return {
    android: Boolean(set.TNGO_ALERTS_ANDROID_ACCOUNT?.trim()),
    ios: Boolean(
      set.TNGO_ALERTS_IOS_KEY?.trim() &&
      set.TNGO_ALERTS_IOS_KEY_ID?.trim() &&
      set.TNGO_ALERTS_IOS_TEAM_ID?.trim(),
    ),
  };
}

const base64Url = (value: string | Uint8Array) =>
  btoa(String.fromCharCode(...(typeof value === "string" ? encoder.encode(value) : value)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
const pem = (value: string) =>
  Uint8Array.from(
    atob(value.replaceAll("\\n", "\n").replace(/-----[A-Z ]+-----|\s/g, "")),
    (character) => character.charCodeAt(0),
  );
const hash = async (value: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

async function signed(header: object, claims: object, key: string, elliptic: boolean) {
  const algorithm = elliptic
    ? { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" }
    : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const signer = await crypto.subtle.importKey("pkcs8", pem(key), algorithm, false, ["sign"]);
  const body = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(claims))}`;
  const signature = await crypto.subtle.sign(algorithm, signer, encoder.encode(body));
  return `${body}.${base64Url(new Uint8Array(signature))}`;
}

// Apple refuses a new pass more than once in 20 minutes and any older than an hour.
let kept: { platform: Platform; key: string; pass: string; until: number }[] = [];
async function pass(platform: Platform, key: string, make: () => Promise<[string, number]>) {
  const now = Date.now();
  const found = kept.find(
    (item) => item.platform === platform && item.key === key && item.until > now,
  );
  if (found) return found.pass;
  const [value, seconds] = await make();
  kept = [
    ...kept.filter((item) => item.platform !== platform),
    { platform, key, pass: value, until: now + seconds * 1000 },
  ];
  return value;
}

/** True when the phone maker says this address no longer exists. */
async function sendAndroid(token: string, kind: string) {
  const account = JSON.parse((env as unknown as AlertSettings).TNGO_ALERTS_ANDROID_ACCOUNT!) as {
    project_id: string;
    client_email: string;
    private_key: string;
  };
  const access = await pass("android", account.client_email, async () => {
    const at = Math.floor(Date.now() / 1000);
    const assertion = await signed(
      { alg: "RS256", typ: "JWT" },
      {
        iss: account.client_email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: at,
        exp: at + 3600,
      },
      account.private_key,
      false,
    );
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`ALERT_ANDROID_PASS_${response.status}`);
    return [((await response.json()) as { access_token: string }).access_token, 3000];
  });
  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: "TNGO", body: words[kind] },
          // The app reads `body` to open the right screen, on both kinds of phone.
          data: { body: JSON.stringify({ kind }) },
          android: {
            ...(replaced(kind) && { collapse_key: kind }),
            notification: { channel_id: "social", ...(replaced(kind) && { tag: kind }) },
          },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (response.ok) return false;
  if (response.status === 404) return true;
  throw new Error(`ALERT_ANDROID_${response.status}`);
}
async function sendIos(token: string, kind: string) {
  const set = env as unknown as AlertSettings;
  const keyId = set.TNGO_ALERTS_IOS_KEY_ID!.trim();
  const access = await pass("ios", keyId, async () => [
    await signed(
      { alg: "ES256", kid: keyId },
      { iss: set.TNGO_ALERTS_IOS_TEAM_ID!.trim(), iat: Math.floor(Date.now() / 1000) },
      set.TNGO_ALERTS_IOS_KEY!,
      true,
    ),
    2400,
  ]);
  const response = await fetch(`https://api.push.apple.com/3/device/${token}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${access}`,
      "apns-topic": APP,
      "apns-push-type": "alert",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 86400),
      ...(replaced(kind) && { "apns-collapse-id": kind }),
    },
    body: JSON.stringify({
      aps: { alert: { title: "TNGO", body: words[kind] }, sound: "default" },
      body: { kind },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) return false;
  if (response.status === 410) return true;
  throw new Error(`ALERT_IOS_${response.status}`);
}

async function isAlertEligible(db: ReturnType<typeof getD1>, profile: string, kind: string) {
  const row = await db
    .prepare(
      `SELECT 1 FROM social_profiles p
       WHERE p.id=? AND p.status='active'
         AND COALESCE(json_extract(p.settings_json,'$.notifications.'||?),1)<>0
       LIMIT 1`,
    )
    .bind(profile, kind)
    .first();
  return Boolean(row);
}

async function deliver(profile: string, kind: string) {
  const ready = alertPlatforms();
  const db = getD1();
  const phones =
    (
      await db
        .prepare(
          `SELECT a.id,a.platform,a.token FROM alert_phones a JOIN social_profiles p ON p.id=a.profile_id
 WHERE a.profile_id=? AND p.status='active' AND COALESCE(json_extract(p.settings_json,'$.notifications.'||?),1)<>0`,
        )
        .bind(profile, kind)
        .all<Phone>()
    ).results ?? [];
  await Promise.all(
    phones
      .filter((phone) => ready[phone.platform])
      .map(async (phone) => {
        try {
          // Recheck active profile and notification opt-out immediately before external dispatch.
          if (!(await isAlertEligible(db, profile, kind))) return;
          const gone = await (phone.platform === "ios" ? sendIos : sendAndroid)(phone.token, kind);
          if (gone) await db.prepare("DELETE FROM alert_phones WHERE id=?").bind(phone.id).run();
        } catch (error) {
          logError("social.alert", error);
        }
      }),
  );
}
/** Never delays or fails the action that caused it. */
export function sendAlert(profile: string, kind: string) {
  const ready = alertPlatforms();
  if (!words[kind] || (!ready.ios && !ready.android)) return;
  waitUntil(deliver(profile, kind).catch((error) => logError("social.alert", error)));
}

function phoneToken(value: unknown, platform?: Platform) {
  const pattern = platform === "ios" ? /^[0-9a-f]{64,200}$/i : /^[A-Za-z0-9:_-]{32,4096}$/;
  if (typeof value !== "string" || !pattern.test(value)) throw new SocialError("INVALID_TOKEN");
  return value;
}
/** One phone belongs to whoever turned alerts on last, so a shared phone never shows another
 * member's alerts. */
export async function addAlertPhone(profile: string, input: Record<string, unknown>) {
  const platform = input.platform;
  if (platform !== "ios" && platform !== "android") throw new SocialError("INVALID_PLATFORM");
  if (!alertPlatforms()[platform]) throw new SocialError("ALERTS_OFF", 503);
  const token = phoneToken(input.token, platform);
  const at = new Date().toISOString();
  await getD1().batch([
    getD1()
      .prepare(
        `INSERT INTO alert_phones(id,profile_id,platform,token,created_at,updated_at) VALUES(?,?,?,?,?,?)
 ON CONFLICT(id) DO UPDATE SET profile_id=excluded.profile_id,updated_at=excluded.updated_at`,
      )
      .bind(await hash(token), profile, platform, token, at, at),
    getD1()
      .prepare(
        "DELETE FROM alert_phones WHERE profile_id=? AND id NOT IN (SELECT id FROM alert_phones WHERE profile_id=? ORDER BY updated_at DESC,id LIMIT ?)",
      )
      .bind(profile, profile, PHONES),
  ]);
  return { ok: true };
}
/** Knowing the address is enough to switch it off, so a phone that is already signed out can. */
export async function removeAlertPhone(input: Record<string, unknown>) {
  await getD1()
    .prepare("DELETE FROM alert_phones WHERE id=?")
    .bind(await hash(phoneToken(input.token)))
    .run();
  return { ok: true };
}
