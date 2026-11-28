import { getD1 } from "../../db";
import {
  openChannelSecret,
  sealChannelSecret,
  type ChannelSecretEnvelope,
} from "./channel-secret-envelope";

type SecretSubjectType =
  "distribution_connection" | "distribution_destination" | "oauth_state" | "live_event";

type SecretPurpose = "oauth_token_bundle" | "pkce_verifier" | "rtmp_stream_key" | "live_ingest_key";

type StoreSecretInput = {
  actor: string;
  channelId: string;
  subjectType: SecretSubjectType;
  subjectId: string;
  purpose: SecretPurpose;
  provider: string;
  value: Record<string, unknown>;
  expiresAt?: string | null;
};

export async function prepareChannelSecret(input: StoreSecretInput) {
  const db = getD1();
  const latest = await db
    .prepare(
      `
      SELECT COALESCE(MAX(secret_version), 0) AS latestVersion
      FROM channel_secret_versions
      WHERE organization_id = 'org_tngo' AND channel_id = ?
        AND subject_type = ? AND subject_id = ? AND purpose = ?
    `,
    )
    .bind(input.channelId, input.subjectType, input.subjectId, input.purpose)
    .first<{ latestVersion: number }>();
  const secretVersion = Number(latest?.latestVersion ?? 0) + 1;
  const envelope = await sealChannelSecret(
    {
      organizationId: "org_tngo",
      channelId: input.channelId,
      provider: input.provider,
      subjectId: input.subjectId,
      purpose: input.purpose,
      version: secretVersion,
    },
    input.value,
  );
  const id = `channel_secret_${crypto.randomUUID()}`;
  return {
    id,
    channelId: input.channelId,
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    purpose: input.purpose,
    secretVersion,
    salt: envelope.salt,
    iv: envelope.iv,
    aadSha256: envelope.aadSha256,
    ciphertext: envelope.ciphertext,
    expiresAt: input.expiresAt ?? null,
    actor: input.actor,
    createdAt: new Date().toISOString(),
  };
}

export function channelSecretInsertStatement(
  db: D1Database,
  secret: Awaited<ReturnType<typeof prepareChannelSecret>>,
) {
  return db
    .prepare(
      `
      INSERT INTO channel_secret_versions
        (id, organization_id, channel_id, subject_type, subject_id, purpose,
         secret_version, algorithm, kdf, key_version, kdf_salt, iv,
         aad_sha256, ciphertext, expires_at, created_by, created_at)
      VALUES (?, 'org_tngo', ?, ?, ?, ?, ?, 'AES-256-GCM', 'HKDF-SHA-256',
              1, ?, ?, ?, ?, ?, ?, ?)
    `,
    )
    .bind(
      secret.id,
      secret.channelId,
      secret.subjectType,
      secret.subjectId,
      secret.purpose,
      secret.secretVersion,
      secret.salt,
      secret.iv,
      secret.aadSha256,
      secret.ciphertext,
      secret.expiresAt,
      secret.actor,
      secret.createdAt,
    );
}

export async function storeChannelSecret(input: StoreSecretInput) {
  const secret = await prepareChannelSecret(input);
  await channelSecretInsertStatement(getD1(), secret).run();
  return { id: secret.id, secretVersion: secret.secretVersion };
}

export async function readChannelSecret<T extends Record<string, unknown>>(input: {
  channelId: string;
  secretId: string;
  provider: string;
  expectedSubjectType: SecretSubjectType;
  expectedSubjectId: string;
  expectedPurpose: SecretPurpose;
}): Promise<T> {
  const row = await getD1()
    .prepare(
      `
      SELECT subject_type AS subjectType, subject_id AS subjectId, purpose,
             secret_version AS secretVersion, algorithm, kdf,
             key_version AS keyVersion, kdf_salt AS salt, iv,
             aad_sha256 AS aadSha256, ciphertext, expires_at AS expiresAt
      FROM channel_secret_versions
      WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
        AND destroyed_at IS NULL AND ciphertext IS NOT NULL
      LIMIT 1
    `,
    )
    .bind(input.secretId, input.channelId)
    .first<{
      subjectType: SecretSubjectType;
      subjectId: string;
      purpose: SecretPurpose;
      secretVersion: number;
      algorithm: string;
      kdf: string;
      keyVersion: number;
      salt: string;
      iv: string;
      aadSha256: string;
      ciphertext: string;
      expiresAt: string | null;
    }>();
  if (
    !row ||
    row.subjectType !== input.expectedSubjectType ||
    row.subjectId !== input.expectedSubjectId ||
    row.purpose !== input.expectedPurpose ||
    row.algorithm !== "AES-256-GCM" ||
    row.kdf !== "HKDF-SHA-256" ||
    row.keyVersion !== 1 ||
    (row.expiresAt && row.expiresAt <= new Date().toISOString())
  ) {
    throw new Error("CHANNEL_SECRET_UNAVAILABLE");
  }
  const envelope: ChannelSecretEnvelope = {
    algorithm: "AES-256-GCM-HKDF-SHA256",
    keyVersion: 1,
    salt: row.salt,
    iv: row.iv,
    ciphertext: row.ciphertext,
    aadSha256: row.aadSha256,
  };
  return openChannelSecret<T>(
    {
      organizationId: "org_tngo",
      channelId: input.channelId,
      provider: input.provider,
      subjectId: input.expectedSubjectId,
      purpose: input.expectedPurpose,
      version: row.secretVersion,
    },
    envelope,
  );
}
