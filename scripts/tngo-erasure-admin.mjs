// Private service binding only. No routes, previews, workers.dev or logging.
const endpoint = "https://trigger-admin.internal/v1/account/delete";
const receiver = "https://tank.tervory.com/v1/tngo-vault/account-retry";
const pending = () => new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });

function encode(value) {
  const bytes =
    value instanceof ArrayBuffer
      ? new Uint8Array(value)
      : new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

const eligibility = `SELECT lease_until, requested_at FROM account_deletions d
  WHERE account_user_id = ? AND purged_at IS NULL AND clerk_deleted_at IS NULL
    AND requested_at <= ? AND lease_until > ? AND lease_until <= ?
    AND (next_retry_at IS NULL OR next_retry_at <= ?)
    AND last_stage = 'intent_pending'
    AND NOT EXISTS (SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=d.account_user_id)`;

export default {
  async fetch(request, env) {
    try {
      if (
        request.method !== "POST" ||
        request.url !== endpoint ||
        request.headers.get("content-type") !== "application/json"
      )
        return pending();
      const raw = await request.text();
      if (raw.length > 160) return pending();
      const { accountUserId, revokeSessions } = JSON.parse(raw);
      if (
        typeof accountUserId !== "string" ||
        !/^trigger:[A-Za-z0-9_-]{1,64}$/.test(accountUserId) ||
        revokeSessions !== true ||
        raw !== JSON.stringify({ accountUserId, revokeSessions })
      )
        return pending();
      const now = Date.now();
      const at = new Date(now).toISOString();
      const row = await env.DB.prepare(eligibility)
        .bind(accountUserId, at, at, new Date(now + 300000).toISOString(), at)
        .first();
      if (
        !row ||
        new Date(row.requested_at).toISOString() !== row.requested_at ||
        new Date(row.lease_until).toISOString() !== row.lease_until
      )
        return pending();
      const iat = Math.floor(now / 1000);
      const exp = Math.min(iat + 30, Math.floor(Date.parse(row.lease_until) / 1000));
      if (exp <= iat + 5) return pending();
      const key = await crypto.subtle.importKey(
        "jwk",
        JSON.parse(env.SIGNING_KEY),
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign"],
      );
      const data =
        encode({ alg: "ES256", typ: "JWT" }) +
        "." +
        encode({
          iss: "tngo-erasure-admin",
          aud: receiver,
          sub: accountUserId,
          iat,
          exp,
          jti: crypto.randomUUID(),
          action: "retry-user-deletion",
          lease: row.lease_until,
          requested: row.requested_at,
        });
      const sig = await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        key,
        new TextEncoder().encode(data),
      );
      const result = await fetch(receiver, {
        method: "POST",
        headers: { Authorization: "Bearer " + data + "." + encode(sig) },
        redirect: "manual",
        signal: AbortSignal.timeout(25000),
      });
      if (result.status !== 200) return pending();
      const ack = await result.json();
      if (
        ack.accountUserId !== accountUserId ||
        ack.deleted !== true ||
        ack.sessionsRevoked !== true ||
        ack.vaultPurged !== true
      )
        return pending();
      return Response.json(
        { accountUserId, deleted: true, sessionsRevoked: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch {
      return pending();
    }
  },
};
