import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

// Intended for a dedicated TNGO cloud scheduler after release authorization.
// The host is fixed so redirects or configuration cannot send the credential elsewhere.
export async function runMediaRecovery({ token, fetchImpl = fetch } = {}) {
  if (!/^[a-f0-9]{64}$/.test(token ?? "")) throw new Error("TNGO recovery credential is not configured.");
  const response = await fetchImpl("https://tngotv.com/api/internal/media-recovery", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(240_000),
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
  });
  if (response.status === 409) return { busy: true };
  if (!response.ok) throw new Error(`TNGO recovery returned HTTP ${response.status}.`);
  const data = await response.json();
  const counts = {};
  for (const key of ["checked", "ready", "processing", "deferred", "attention"]) {
    if (!Number.isSafeInteger(data?.[key]) || data[key] < 0 || data[key] > 5) throw new Error("Invalid TNGO recovery result.");
    counts[key] = data[key];
  }
  return { ...counts, busy: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await runMediaRecovery({ token: process.env.TNGO_MEDIA_RECOVERY_TOKEN });
    console.log(JSON.stringify({ event: "tngo.media_recovery", ...result }));
    if (result.attention || result.deferred) process.exitCode = 2;
  } catch {
    console.error("TNGO media recovery failed; check hosted configuration and processing health.");
    process.exitCode = 1;
  }
}
