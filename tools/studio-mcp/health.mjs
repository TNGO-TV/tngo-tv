export class HealthError extends Error {}

const healthUrl = "https://tngo.tv/api/studio/media-recovery";

export async function readProcessingHealth(request) {
  const response = await request.get(healthUrl, { maxRedirects: 0 });
  try {
    if (response.status() === 401) {
      throw new HealthError("Sign in to TNGO in the Studio browser window and retry.");
    }
    if (response.status() === 403) throw new HealthError("Studio owner access is required.");
    if (!response.ok()) throw new HealthError("Studio processing health is unavailable.");

    const { recovery, jobs } = await response.json();
    if (
      !["recent", "stale", "never_run"].includes(recovery?.heartbeat) ||
      ![jobs?.processing, jobs?.stalled, jobs?.failed, jobs?.uncertainSubmissions].every(
        (value) => Number.isSafeInteger(value) && value >= 0,
      ) ||
      (recovery.completedAt != null && !Number.isFinite(Date.parse(recovery.completedAt)))
    ) {
      throw new HealthError("Studio returned an invalid health response.");
    }
    return {
      heartbeat: recovery.heartbeat,
      lastCompletedAt: recovery.completedAt ? new Date(recovery.completedAt).toISOString() : null,
      processing: jobs.processing,
      stalled: jobs.stalled,
      failed: jobs.failed,
      uncertainSubmissions: jobs.uncertainSubmissions,
    };
  } finally {
    await response.dispose();
  }
}
