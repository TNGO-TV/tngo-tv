import { logError } from "./log";
import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";
import { FOUNDING_DRIVE_CONNECTION_ID } from "../domain/founding-drive-transfer";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type DriveOauthTokenBundle = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  scope: string;
  tokenType: string;
};

type Envelope = {
  salt: string;
  iv: string;
  aadSha256: string;
  ciphertext: string;
};

export function driveTransferSecretConfigured() {
  try {
    return masterKey().byteLength === 32;
  } catch (error) {
    if (!(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError")))
      logError("studio.drive.configure", error);

    return false;
  }
}

export async function prepareDriveTokenSecret(input: {
  actor: string;
  value: DriveOauthTokenBundle;
}) {
  const db = getD1();
  const latest = await db
    .prepare(
      `
      SELECT COALESCE(MAX(secret_version), 0) AS latestVersion
      FROM drive_transfer_secret_versions
      WHERE organization_id = 'org_tngo' AND connection_id = ?
        AND purpose = 'oauth_token_bundle'
    `,
    )
    .bind(FOUNDING_DRIVE_CONNECTION_ID)
    .first<{ latestVersion: number }>();
  const secretVersion = Number(latest?.latestVersion ?? 0) + 1;
  const envelope = await seal(input.value, secretVersion);
  return {
    id: `drive_secret_${crypto.randomUUID()}`,
    secretVersion,
    ...envelope,
    actor: input.actor,
    createdAt: new Date().toISOString(),
  };
}

export function driveTokenSecretInsertStatement(
  db: D1Database,
  secret: Awaited<ReturnType<typeof prepareDriveTokenSecret>>,
) {
  return db
    .prepare(
      `
      INSERT INTO drive_transfer_secret_versions
        (id, organization_id, connection_id, purpose, secret_version,
         algorithm, kdf, key_version, kdf_salt, iv, aad_sha256, ciphertext,
         created_by, created_at)
      VALUES (?, 'org_tngo', ?, 'oauth_token_bundle', ?, 'AES-256-GCM',
              'HKDF-SHA-256', 1, ?, ?, ?, ?, ?, ?)
    `,
    )
    .bind(
      secret.id,
      FOUNDING_DRIVE_CONNECTION_ID,
      secret.secretVersion,
      secret.salt,
      secret.iv,
      secret.aadSha256,
      secret.ciphertext,
      secret.actor,
      secret.createdAt,
    );
}

export async function readDriveTokenSecret(secretId: string) {
  const row = await getD1()
    .prepare(
      `
      SELECT secret_version AS secretVersion, algorithm, kdf,
             key_version AS keyVersion, kdf_salt AS salt, iv,
             aad_sha256 AS aadSha256, ciphertext
      FROM drive_transfer_secret_versions
      WHERE id = ? AND organization_id = 'org_tngo' AND connection_id = ?
        AND purpose = 'oauth_token_bundle'
      LIMIT 1
    `,
    )
    .bind(secretId, FOUNDING_DRIVE_CONNECTION_ID)
    .first<{
      secretVersion: number;
      algorithm: string;
      kdf: string;
      keyVersion: number;
      salt: string;
      iv: string;
      aadSha256: string;
      ciphertext: string;
    }>();
  if (
    !row ||
    row.algorithm !== "AES-256-GCM" ||
    row.kdf !== "HKDF-SHA-256" ||
    Number(row.keyVersion) !== 1
  ) {
    throw new Error("DRIVE_TOKEN_UNAVAILABLE");
  }
  return open<DriveOauthTokenBundle>(row, Number(row.secretVersion));
}

async function seal(value: DriveOauthTokenBundle, version: number): Promise<Envelope> {
  const plaintext = encoder.encode(JSON.stringify(value));
  if (plaintext.byteLength > 64 * 1024) throw new Error("DRIVE_TOKEN_TOO_LARGE");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = encoder.encode(aadValue(version));
  const key = await derivedKey(salt, version);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: exactBuffer(iv), additionalData: exactBuffer(aad) },
    key,
    exactBuffer(plaintext),
  );
  return {
    salt: base64UrlEncode(salt),
    iv: base64UrlEncode(iv),
    aadSha256: await sha256Hex(aad.buffer),
    ciphertext: base64UrlEncode(new Uint8Array(ciphertext)),
  };
}

async function open<T extends Record<string, unknown>>(envelope: Envelope, version: number) {
  const salt = base64UrlDecode(envelope.salt);
  const iv = base64UrlDecode(envelope.iv);
  const aad = encoder.encode(aadValue(version));
  if ((await sha256Hex(aad.buffer)) !== envelope.aadSha256) {
    throw new Error("DRIVE_TOKEN_CONTEXT_MISMATCH");
  }
  const key = await derivedKey(salt, version);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: exactBuffer(iv), additionalData: exactBuffer(aad) },
    key,
    exactBuffer(base64UrlDecode(envelope.ciphertext)),
  );
  return JSON.parse(decoder.decode(plaintext)) as T;
}

async function derivedKey(salt: Uint8Array, version: number) {
  const baseKey = await crypto.subtle.importKey("raw", exactBuffer(masterKey()), "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: exactBuffer(salt),
      info: exactBuffer(encoder.encode(`tngo-drive-transfer|oauth_token_bundle|v${version}`)),
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function masterKey() {
  const encoded = env.TNGO_SOCIAL_TOKEN_KEK_V1?.trim();
  if (!encoded) throw new Error("TNGO_SOCIAL_TOKEN_KEK_V1_UNAVAILABLE");
  const key = base64UrlDecode(encoded);
  if (key.byteLength !== 32) throw new Error("TNGO_SOCIAL_TOKEN_KEK_V1_INVALID");
  return key;
}

function aadValue(version: number) {
  return `tngo-drive-transfer|org_tngo|${FOUNDING_DRIVE_CONNECTION_ID}|oauth_token_bundle|${version}`;
}

function base64UrlEncode(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function exactBuffer(value: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy.buffer;
}
