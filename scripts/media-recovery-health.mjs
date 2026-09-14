import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

export async function checkRecoveryHealth({ token, fetchImpl = fetch } = {}) {
  if (!/^[a-f0-9]{64}$/.test(token ?? "")) throw new Error("Recovery credential unavailable.");
  const response = await fetchImpl("https://tngotv.com/api/internal/media-recovery", {
    redirect: "error", signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
  });
  if (!response.ok) throw new Error("Recovery health unavailable.");
  const data = await response.json();
  if (!["recent", "stale", "never_run"].includes(data?.recovery?.heartbeat)) throw new Error("Invalid recovery health.");
  const summary = { heartbeat: data.recovery.heartbeat };
  for (const key of ["processing", "stalled", "failed", "uncertainSubmissions"]) {
    if (!Number.isSafeInteger(data?.jobs?.[key]) || data.jobs[key] < 0) throw new Error("Invalid recovery count.");
    summary[key] = data.jobs[key];
  }
  if (!Array.isArray(data.checks)) throw new Error("Invalid recovery checks.");
  summary.attention = data.checks.filter((check) => check?.outcome === "attention").length;
  summary.healthy = summary.heartbeat === "recent" && !summary.stalled && !summary.failed && !summary.uncertainSubmissions && !summary.attention;
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await checkRecoveryHealth({ token: process.env.TNGO_MEDIA_RECOVERY_TOKEN });
    console.log(JSON.stringify({ event: "tngo.media_recovery_health", ...result }));
    if (!result.healthy) process.exitCode = 2;
  } catch {
    console.error("TNGO recovery health could not be verified.");
    process.exitCode = 1;
  }
}
