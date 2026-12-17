import { logError } from "./log";
import { env } from "cloudflare:workers";
import { sha256Hex } from "./crypto";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const algorithm = "AES-256-GCM-HKDF-SHA256" as const;

export type ChannelSecretContext = {
  organizationId: string;
  channelId: string;
  provider: string;
  subjectId: string;
  purpose: string;
  version: number;
};

export type ChannelSecretEnvelope = {
  algorithm: typeof algorithm;
  keyVersion: number;
  salt: string;
  iv: string;
  ciphertext: string;
  aadSha256: string;
};

export function channelSecretEncryptionConfigured() {
  try {
    return readMasterKey(currentKeyVersion()).byteLength === 32;
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("studio.encryption.configure", error);

    return false;
  }
}

export async function sealChannelSecret(
  context: ChannelSecretContext,
  value: Record<string, unknown>,
  keyVersion = currentKeyVersion(),
): Promise<ChannelSecretEnvelope> {
  const plaintext = encoder.encode(JSON.stringify(value));
  if (plaintext.byteLength > 64 * 1024) throw new Error("CHANNEL_SECRET_TOO_LARGE");

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = encoder.encode(canonicalAad(context));
  const key = await deriveKey(context, salt, keyVersion);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: exactBuffer(iv), additionalData: exactBuffer(aad) },
    key,
    exactBuffer(plaintext),
  );

  return {
    algorithm,
    keyVersion,
    salt: base64UrlEncode(salt),
    iv: base64UrlEncode(iv),
    ciphertext: base64UrlEncode(new Uint8Array(ciphertext)),
    aadSha256: await sha256Hex(aad.buffer),
  };
}

export async function openChannelSecret<T extends Record<string, unknown>>(
  context: ChannelSecretContext,
  envelope: ChannelSecretEnvelope,
): Promise<T> {
  if (
    envelope.algorithm !== algorithm ||
    !Number.isSafeInteger(envelope.keyVersion) ||
    envelope.keyVersion < 1 ||
    envelope.keyVersion > 1000
  ) {
    throw new Error("CHANNEL_SECRET_ALGORITHM_UNSUPPORTED");
  }
  const salt = base64UrlDecode(envelope.salt);
  const iv = base64UrlDecode(envelope.iv);
  const aad = encoder.encode(canonicalAad(context));
  if ((await sha256Hex(aad.buffer)) !== envelope.aadSha256) {
    throw new Error("CHANNEL_SECRET_CONTEXT_MISMATCH");
  }
  const key = await deriveKey(context, salt, envelope.keyVersion);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: exactBuffer(iv), additionalData: exactBuffer(aad) },
    key,
    exactBuffer(base64UrlDecode(envelope.ciphertext)),
  );
  return JSON.parse(decoder.decode(plaintext)) as T;
}

async function deriveKey(context: ChannelSecretContext, salt: Uint8Array, keyVersion: number) {
  const master = readMasterKey(keyVersion);
  const baseKey = await crypto.subtle.importKey("raw", exactBuffer(master), "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: exactBuffer(salt),
      info: exactBuffer(
        encoder.encode(
          `tngo-channel-secret|${context.provider}|${context.purpose}|v${context.version}`,
        ),
      ),
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Re-encrypt in memory; callers must persist with their existing compare-and-swap guard. */
export async function rewrapChannelSecret(
  context: ChannelSecretContext,
  envelope: ChannelSecretEnvelope,
  targetKeyVersion = currentKeyVersion(),
): Promise<ChannelSecretEnvelope> {
  const value = await openChannelSecret(context, envelope);
  return sealChannelSecret(context, value, targetKeyVersion);
}

function currentKeyVersion() {
  const value = env.TNGO_SOCIAL_TOKEN_KEK_VERSION;
  const version = value === undefined || value === "" ? 1 : Number(value);
  if (!Number.isSafeInteger(version) || version < 1 || version > 1000)
    throw new Error("CHANNEL_SECRET_KEY_VERSION_INVALID");
  return version;
}

function readMasterKey(version: number) {
  if (!Number.isSafeInteger(version) || version < 1 || version > 1000)
    throw new Error("CHANNEL_SECRET_KEY_VERSION_INVALID");
  const binding = `TNGO_SOCIAL_TOKEN_KEK_V${version}`;
  const raw =
    version === 1
      ? env.TNGO_SOCIAL_TOKEN_KEK_V1
      : (env as unknown as Record<string, unknown>)[binding];
  const encoded = typeof raw === "string" ? raw.trim() : "";
  if (!encoded) throw new Error("CHANNEL_SECRET_KEY_UNAVAILABLE");
  const key = base64UrlDecode(encoded);
  if (key.byteLength !== 32) throw new Error("CHANNEL_SECRET_KEY_INVALID");
  return key;
}

function canonicalAad(context: ChannelSecretContext) {
  return [
    "tngo-channel-secret",
    context.organizationId,
    context.channelId,
    context.provider,
    context.subjectId,
    context.purpose,
    String(context.version),
  ].join("|");
}

function base64UrlEncode(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function exactBuffer(value: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy.buffer;
}
