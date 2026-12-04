/** Describe the recorded result of a submit/reconcile request without inferring readiness from HTTP success. */
export function mediaProcessingMessage(title: string, payload: unknown) {
  const result =
    payload && typeof payload === "object"
      ? (payload as { job?: { status?: string }; replayed?: boolean })
      : null;
  switch (result?.job?.status) {
    case "ready":
      return `${title} is ready in the TNGO player.`;
    case "processing":
      return `${title} ${result?.replayed ? "continues processing" : "is being prepared"} in Cloudflare Stream.`;
    case "submitting":
      return `The provider handoff for ${title} is still being confirmed. Check its status again.`;
    case "provider_error":
    case "failed":
      return `${title} has a confirmed processing failure. Review the source and recorded issue before retrying.`;
    default:
      return `${title}: the request completed, but processing readiness was not confirmed. Refresh the queue.`;
  }
}
