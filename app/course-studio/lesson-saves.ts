/** Saving builder lessons (slides, quizzes). One editing session per lesson, kept while the studio is open:
 * - a change is saved 800 ms after the last edit, one save at a time, each on the version the
 *   previous save returned, then queued for the content check (submit) as before;
 * - leaving a lesson (another lesson, another tab, closing the studio) saves pending changes
 *   at once, and leaving the page sends them with keepalive;
 * - returning to a lesson never reloads it while it has unsaved or in-flight changes: it waits
 *   for its saves and continues from the value and version they left. */

export type SaveReport =
  { state: "saved" } | { state: "conflict" | "revoked" | "closed" | "error"; message: string };
type Params = Record<string, unknown>;
/** How a builder's value becomes the lesson's parameters, and back. */
export type LessonFormat<V> = {
  build(saved: Params, value: V): Params;
  read(params: Params, lessonId: string): V;
};
type Session<V> = {
  draft: string;
  lessonId: string;
  params: Params;
  etag: string | null;
  /** The builder's latest value for this lesson. */
  value: V;
  title: string;
  /** A value waiting to be saved (null: everything is saved or being saved). */
  pending: V | null;
  timer: ReturnType<typeof setTimeout> | null;
  running: Promise<void>;
  saving: boolean;
  retrySubmit: boolean;
  refreshOnOpen: boolean;
};

const ROOT = "/api/academy-studio/h5p/";
export class LessonError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function lessonJson<T>(response: Response): Promise<T> {
  const result = (await response.json().catch(() => ({}))) as T & {
    message?: string;
    error?: string;
  };
  if (!response.ok)
    throw new LessonError(
      result.message || "The lesson is unavailable.",
      result.error === "ACADEMY_H5P_SESSION_CLOSED"
        ? 410
        : result.error === "ACADEMY_H5P_UNAVAILABLE"
          ? 403
          : response.status,
    );
  return result;
}
export const lessonErrorReport = (error: unknown): Exclude<SaveReport, { state: "saved" }> => {
  const status = error instanceof LessonError ? error.status : 0;
  const message = error instanceof Error ? error.message : "The lesson is unavailable.";
  return {
    state:
      status === 410
        ? "closed"
        : status === 409
          ? "conflict"
          : status === 401 || status === 403
            ? "revoked"
            : "error",
    message,
  };
};

/** Each save's outcome is a "report" event carrying a SaveReport. */
export class SaveEvent extends Event {
  constructor(
    readonly result: SaveReport,
    readonly lessonId: string,
  ) {
    super("report");
  }
}
export class LessonSaves<V> extends EventTarget {
  private sessions = new Map<string, Session<V>>();
  private opening = new Map<string, Promise<Session<V>>>();
  constructor(
    private readonly send: typeof fetch,
    private readonly format: LessonFormat<V>,
    private readonly delay = 800,
  ) {
    super();
  }
  private report(result: SaveReport, lessonId: string) {
    this.dispatchEvent(new SaveEvent(result, lessonId));
  }

  /** The lesson's editing session: its draft and the builder's value. */
  async open(courseId: string, lessonId: string, signal?: AbortSignal) {
    const key = `${courseId}/${lessonId}`;
    let session = this.sessions.get(key);
    if (session) {
      await this.flush(key);
      if (!session.refreshOnOpen || session.pending !== null || session.retrySubmit) {
        return { draft: session.draft, value: session.value };
      }
      this.sessions.delete(key);
    }
    let opening = this.opening.get(key);
    if (!opening) {
      opening = this.start(courseId, lessonId).finally(() => this.opening.delete(key));
      this.opening.set(key, opening);
    }
    session = await opening;
    signal?.throwIfAborted();
    this.sessions.set(key, session);
    return { draft: session.draft, value: session.value };
  }

  private async start(courseId: string, lessonId: string, signal?: AbortSignal) {
    const { id, saved, submitted_etag } = await lessonJson<{
      id: string;
      saved?: boolean;
      submitted_etag?: string | null;
    }>(
      await this.send(ROOT + "drafts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, lessonId }),
        cache: "no-store",
        signal,
      }),
    );
    let params: Params = {},
      etag: string | null = null;
    if (saved) {
      const read = await this.send(`${ROOT}${encodeURIComponent(id)}/params/${lessonId}`, {
        cache: "no-store",
        signal,
      });
      params = (await lessonJson<{ params: { params: Params } }>(read)).params.params;
      etag = read.headers.get("etag");
      if (etag && etag !== JSON.stringify(submitted_etag)) await this.submit(id, etag);
    }
    return {
      draft: id,
      lessonId,
      params,
      etag,
      value: this.format.read(params, lessonId),
      title: "",
      pending: null,
      timer: null,
      running: Promise.resolve(),
      saving: false,
      retrySubmit: false,
      refreshOnOpen: false,
    } satisfies Session<V>;
  }

  /** The builder changed the lesson: save it shortly. */
  change(courseId: string, lessonId: string, value: V, title: string) {
    const session = this.sessions.get(`${courseId}/${lessonId}`);
    if (!session) return;
    session.value = value;
    session.pending = value;
    session.title = title;
    if (session.timer) clearTimeout(session.timer);
    session.timer = setTimeout(() => void this.flush(`${courseId}/${lessonId}`), this.delay);
  }

  /** Saves the lesson's pending changes now; resolves when its saves have finished. */
  flush(key: string): Promise<void> {
    const session = this.sessions.get(key);
    if (!session) return Promise.resolve();
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;
    session.running = session.running.then(() => this.save(session));
    return session.running;
  }
  flushAll() {
    return Promise.all([...this.sessions.keys()].map((key) => this.flush(key)));
  }

  get hasUnsavedChanges() {
    return [...this.sessions.values()].some(
      (session) => session.pending !== null || session.saving || session.retrySubmit,
    );
  }

  private async submit(draft: string, etag: string) {
    await lessonJson(
      await this.send(ROOT + encodeURIComponent(draft) + "/submit", {
        method: "POST",
        headers: { "content-type": "application/json", "if-match": etag },
        body: "{}",
        cache: "no-store",
        keepalive: true,
      }),
    );
  }

  private async save(session: Session<V>) {
    const value = session.pending;
    if (value === null && !session.retrySubmit) return;
    session.pending = null;
    session.saving = true;
    try {
      const base = `${ROOT}${encodeURIComponent(session.draft)}/`;
      if (value !== null) {
        session.retrySubmit = false;
        const params = this.format.build(session.params, value);
        const body = JSON.stringify({ params, metadata: { title: session.title } });
        const response = await this.send(base + "save", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(session.etag ? { "if-match": session.etag } : { "if-none-match": "*" }),
          },
          keepalive: new Blob([body]).size <= 60000,
          body,
          cache: "no-store",
        });
        await lessonJson(response);
        const etag = response.headers.get("etag");
        session.params = params;
        session.etag = etag;
        if (!etag) throw new Error("The saved lesson version is missing.");
        session.retrySubmit = true;
      }
      if (session.etag) await this.submit(session.draft, session.etag);
      session.retrySubmit = false;
      this.report({ state: "saved" }, session.lessonId);
    } catch (error) {
      // Not saved: the value stays pending, so the next change or leaving the lesson retries.
      if (!session.retrySubmit) session.pending ??= value;
      this.report(lessonErrorReport(error), session.lessonId);
    } finally {
      session.saving = false;
    }
  }

  /** The page is going away: send every lesson's pending changes so they outlive it. The
   * serial queue lets the latest edit follow a save already in flight. */
  leavePage() {
    const sessions = [...this.sessions.values()];
    for (const session of sessions) {
      session.refreshOnOpen = true;
      if (session.timer) clearTimeout(session.timer);
      session.timer = null;
      session.running = session.running.then(() => this.save(session));
    }
  }
}
