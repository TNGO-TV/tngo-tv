import { testModeAttestation } from "./test-mode-attestation.mjs";

export const ATTEST_PATH = "/_tngo/test-mode-attestation";
export const ATTEST_FAILURE_STAGES = Object.freeze([
  "challenge_rejected", "control_plane_unavailable", "control_plane_rejected", "metadata_invalid", "storage_mismatch",
]);
const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
const stopped = () => new Response("Test environment temporarily unavailable", { status: 503, headers });
const denied = stage => new Response(null, { status: 403, headers: { ...headers, "x-tngo-attestation-failure": stage } });

// This module is copied into the verified test artifact, never production.
// The app is dynamically loaded only after both the phase and mode checks pass.
export function createTestRuntimeGuard({ identity, loadApp, fetchImpl = fetch, now = Date.now }) {
  if (!/^[a-f0-9]{32}$/.test(identity.account) || !/^[a-f0-9]{40}$/.test(identity.sha)
    || !/^[a-f0-9]{64}$/.test(identity.buildId) || !["bootstrap", "active"].includes(identity.phase)
    || !/^https:\/\/tngo-tv-test\.[a-z0-9-]+\.workers\.dev$/.test(identity.origin)) throw Error("Invalid test artifact identity");
  const settingsUrl = `https://api.cloudflare.com/client/v4/accounts/${identity.account}/workers/scripts/tngo-tv-test/settings`;
  async function attest(request, env) {
    const url = new URL(request.url);
    if (url.origin !== identity.origin || request.method !== "GET" || url.search) return new Response(null, { status: 404, headers });
    const authorization = request.headers.get("authorization") ?? "";
    const nonce = request.headers.get("x-tngo-attestation-nonce") ?? "";
    if (!/^Bearer [A-Za-z0-9._~+/-]{20,512}={0,2}$/.test(authorization) || !/^[a-f0-9]{64}$/.test(nonce)) return denied("challenge_rejected");
    let stage = "control_plane_unavailable";
    try {
      // Existing deployment authority must read this exact account/Worker.
      // Neither the credential nor the API response is logged or returned.
      // Workers implements manual/follow, not the Fetch standard's error mode.
      // Keep redirects unfollowed; every non-2xx response is rejected below.
      const response = await fetchImpl(settingsUrl, { method: "GET", headers: { Authorization: authorization }, redirect: "manual", signal: AbortSignal.timeout(15000) });
      if (!response.ok) return denied("control_plane_rejected");
      stage = "metadata_invalid";
      const text = await response.text();
      if (text.length > 1_000_000) return denied(stage);
      const metadata = JSON.parse(text);
      const bindings = metadata?.result?.bindings;
      if (metadata.success !== true || !Array.isArray(bindings) || new Set(bindings.map(b => b.name)).size !== bindings.length) return denied(stage);
      const db = bindings.filter(b => b.type === "d1"), r2 = bindings.filter(b => b.type === "r2_bucket");
      if (db.length !== 1 || db[0].name !== "DB" || db[0].id !== identity.databaseId
        || r2.length !== 1 || r2[0].name !== "BUCKET" || r2[0].bucket_name !== "tngo-tv-test") return denied("storage_mismatch");
      return Response.json({ ...testModeAttestation(env), nonce, sha: identity.sha, buildId: identity.buildId,
        phase: identity.phase, issuedAt: now() }, { headers });
    } catch {
      return denied(stage);
    }
  }
  return {
    async fetch(request, env, ctx) {
      if (new URL(request.url).pathname === ATTEST_PATH) return attest(request, env);
      if (identity.phase !== "active" || !testModeAttestation(env).safe) return stopped();
      const app = (await loadApp()).default;
      return app.fetch(request, env, ctx);
    },
    async scheduled(event, env, ctx) {
      if (identity.phase !== "active" || !testModeAttestation(env).safe) return;
      const app = (await loadApp()).default;
      if (typeof app.scheduled === "function") return app.scheduled(event, env, ctx);
    },
  };
}
