/** Saving builder lessons (slides, quizzes). One editing session per lesson, kept while the studio is open:
 * - a change is saved 800 ms after the last edit, one save at a time, each on the version the
 *   previous save returned, then queued for the content check (submit) as before;
 * - leaving a lesson (another lesson, another tab, closing the studio) saves pending changes
 *   at once, and leaving the page sends them with keepalive;
 * - returning to a lesson never reloads it while it has unsaved or in-flight changes: it waits
 *   for its saves and continues from the value and version they left. */

export type SaveReport =
  { state: "saved" } | { state: "conflict" | "revoked" | "error"; message: string };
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
  const result = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok)
    throw new LessonError(result.message || "The lesson is unavailable.", response.status);
  return result;
}
const reportOf = (error: unknown): SaveReport => {
  const status = error instanceof LessonError ? error.status : 0;
  const message = error instanceof Error ? error.message : "The lesson is unavailable.";
  return {
    state: status === 409 ? "conflict" : status === 401 || status === 403 ? "revoked" : "error",
    message,
  };
};

/** Each save's outcome is a "report" event carrying a SaveReport. */
export class SaveEvent extends Event {
  constructor(readonly result: SaveReport) {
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
  private report(result: SaveReport) {
    this.dispatchEvent(new SaveEvent(result));
  }

  /** The lesson's editing session: its draft and the builder's value. */
  async open(courseId: string, lessonId: string, signal?: AbortSignal) {
    const key = `${courseId}/${lessonId}`;
    let session = this.sessions.get(key);
    if (session) {
      await this.flush(key);
      return { draft: session.draft, value: session.value };
    }
    let opening = this.opening.get(key);
    if (!opening) {
      opening = this.start(courseId, lessonId, signal).finally(() => this.opening.delete(key));
      this.opening.set(key, opening);
    }
    session = await opening;
    this.sessions.set(key, session);
    return { draft: session.draft, value: session.value };
  }

  private async start(courseId: string, lessonId: string, signal?: AbortSignal) {
    const { id, saved } = await lessonJson<{ id: string; saved?: boolean }>(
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

  private async save(session: Session<V>) {
    const value = session.pending;
    if (value === null) return;
    session.pending = null;
    try {
      const base = `${ROOT}${encodeURIComponent(session.draft)}/`;
      const params = this.format.build(session.params, value);
      const response = await this.send(base + "save", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(session.etag ? { "if-match": session.etag } : { "if-none-match": "*" }),
        },
        body: JSON.stringify({ params, metadata: { title: session.title } }),
        cache: "no-store",
      });
      await lessonJson(response);
      const etag = response.headers.get("etag");
      session.params = params;
      session.etag = etag;
      if (etag)
        await lessonJson(
          await this.send(base + "submit", {
            method: "POST",
            headers: { "content-type": "application/json", "if-match": etag },
            body: "{}",
            cache: "no-store",
          }),
        );
      this.report({ state: "saved" });
    } catch (error) {
      // Not saved: the value stays pending, so the next change or leaving the lesson retries.
      session.pending ??= value;
      this.report(reportOf(error));
    }
  }

  /** The page is going away: send every lesson's pending changes so they outlive it. The
   * sessions are dropped, so a page restored from the browser's cache opens them again from
   * what was saved. */
  leavePage() {
    const sessions = [...this.sessions.values()];
    this.sessions.clear();
    for (const session of sessions) {
      if (session.pending === null) continue;
      if (session.timer) clearTimeout(session.timer);
      session.timer = null;
      const params = this.format.build(session.params, session.pending);
      void this.send(`${ROOT}${encodeURIComponent(session.draft)}/save`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(session.etag ? { "if-match": session.etag } : { "if-none-match": "*" }),
        },
        body: JSON.stringify({ params, metadata: { title: session.title } }),
        keepalive: true,
      }).catch(() => undefined);
    }
  }
}
