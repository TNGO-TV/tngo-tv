export type AcademyResume = {
  resumeScope: string;
  mediaRevision: string;
  positionMs: number;
  version: number;
  updatedAt: string | null;
};

export type ResumeStatus = "ready" | "saving" | "saved" | "error" | "conflict" | "unavailable";

function resumeFrom(value: unknown): AcademyResume {
  const item = value && typeof value === "object" && "resume" in value ? value.resume : null;
  if (
    !item ||
    typeof item !== "object" ||
    !("resumeScope" in item) ||
    !("mediaRevision" in item) ||
    !("positionMs" in item) ||
    !("version" in item) ||
    !("updatedAt" in item) ||
    typeof item.resumeScope !== "string" ||
    !/^[a-f0-9]{64}$/.test(item.resumeScope) ||
    typeof item.mediaRevision !== "string" ||
    !item.mediaRevision ||
    item.mediaRevision.length > 256 ||
    !Number.isSafeInteger(item.positionMs) ||
    Number(item.positionMs) < 0 ||
    !Number.isSafeInteger(item.version) ||
    Number(item.version) < 0 ||
    !(item.updatedAt === null || typeof item.updatedAt === "string")
  )
    throw new Error("Invalid saved position");
  return item as AcademyResume;
}

/** One serialized writer per playing lesson. Completion remains a separate record. */
export function createAcademyResume({
  endpoint,
  mediaRevision,
  fetcher = fetch,
  onStatus = () => {},
}: {
  endpoint: string;
  mediaRevision: string;
  fetcher?: typeof fetch;
  onStatus?: (status: ResumeStatus) => void;
}) {
  let state: AcademyResume | null = null;
  let pending: number | null = null;
  let retryBody: {
    resumeScope: string;
    mediaRevision: string;
    positionMs: number;
    expectedVersion: number;
  } | null = null;
  let running: Promise<void> | null = null;
  let failed = false;
  let blocked = false;
  let closed = false;

  async function drain() {
    while (!closed && !blocked && (retryBody || pending !== null) && state) {
      const body = retryBody ?? {
        resumeScope: state.resumeScope,
        mediaRevision,
        positionMs: pending!,
        expectedVersion: state.version,
      };
      if (!retryBody) pending = null;
      if (!retryBody && body.positionMs === state.positionMs) continue;
      onStatus("saving");
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const response = await fetcher(endpoint, {
          method: "PUT",
          cache: "no-store",
          keepalive: true,
          signal: controller.signal,
          headers: { accept: "application/json", "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        if (response.status === 409) {
          blocked = true;
          onStatus("conflict");
          return;
        }
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          blocked = true;
          onStatus("unavailable");
          return;
        }
        if (!response.ok) throw new Error("Position save failed");
        const saved = resumeFrom(await response.json());
        if (
          saved.resumeScope !== body.resumeScope ||
          saved.mediaRevision !== mediaRevision ||
          saved.version !== body.expectedVersion + 1
        )
          throw new Error("Invalid saved position");
        state = saved;
        retryBody = null;
        failed = false;
        onStatus("saved");
      } catch {
        // Keep the exact ambiguous write for an idempotent retry before any
        // newer position. Never refresh a competing version and overwrite it.
        retryBody = body;
        failed = true;
        onStatus("error");
        return;
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  const flush = (): Promise<void> => {
    if (running) return running;
    if (!state || closed || failed || blocked) return Promise.resolve();
    running = drain().finally(() => {
      running = null;
      if (!closed && !failed && !blocked && pending !== null) void flush();
    });
    return running;
  };

  return {
    async load(signal?: AbortSignal) {
      const response = await fetcher(endpoint, {
        cache: "no-store",
        signal,
        headers: { accept: "application/json" },
      });
      if (!response.ok) {
        onStatus("unavailable");
        throw new Error("Saved position unavailable");
      }
      const result = resumeFrom(await response.json());
      if (closed) throw new Error("Saved position session closed");
      if (result.mediaRevision !== mediaRevision) {
        blocked = true;
        onStatus("conflict");
        throw new Error("Video revision changed");
      }
      state = result;
      onStatus("ready");
      return result;
    },
    record(positionMs: number) {
      if (
        closed ||
        !Number.isFinite(positionMs) ||
        positionMs < 0 ||
        !Number.isSafeInteger(Math.round(positionMs))
      )
        return Promise.resolve();
      pending = Math.round(positionMs);
      return flush();
    },
    retry() {
      if (blocked) return Promise.resolve();
      failed = false;
      return flush();
    },
    close(positionMs?: number) {
      // Finish at most one already-started/final keepalive write. An abandoned
      // player must never drain a second queued request under a later session.
      if (
        !closed &&
        !running &&
        positionMs !== undefined &&
        Number.isFinite(positionMs) &&
        positionMs >= 0 &&
        Number.isSafeInteger(Math.round(positionMs))
      ) {
        pending = Math.round(positionMs);
        void flush();
      }
      closed = true;
      pending = null;
      return running ?? Promise.resolve();
    },
  };
}
