/** Saving slide lessons. One editing session per lesson, kept while the studio is open:
 * - a change is saved 800 ms after the last edit, one save at a time, each on the version the
 *   previous save returned, then queued for the content check (submit) as before;
 * - leaving a lesson (another lesson, another tab, closing the studio) saves pending changes
 *   at once, and leaving the page sends them with keepalive;
 * - returning to a lesson never reloads it while it has unsaved or in-flight changes: it waits
 *   for its saves and continues from the slides and version they left. */
import { presentationParams, slidesFrom, type AnySlide } from "./slide-model";

export type SaveReport =
  { state: "saved" } | { state: "conflict" | "revoked" | "error"; message: string };
type Params = Record<string, unknown>;
type Session = {
  draft: string;
  lessonId: string;
  params: Params;
  etag: string | null;
  /** The builder's latest slides for this lesson. */
  slides: AnySlide[];
  title: string;
  /** Slides waiting to be saved (null: everything is saved or being saved). */
  pending: AnySlide[] | null;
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
export class LessonSaves extends EventTarget {
  private sessions = new Map<string, Session>();
  private opening = new Map<string, Promise<Session>>();
  constructor(
    private readonly send: typeof fetch,
    private readonly delay = 800,
  ) {
    super();
  }
  private report(result: SaveReport) {
    this.dispatchEvent(new SaveEvent(result));
  }

  /** The lesson's editing session: its draft and slides. */
  async open(courseId: string, lessonId: string, signal?: AbortSignal) {
    const key = `${courseId}/${lessonId}`;
    let session = this.sessions.get(key);
    if (session) {
      await this.flush(key);
      return { draft: session.draft, slides: session.slides };
    }
    let opening = this.opening.get(key);
    if (!opening) {
      opening = this.start(courseId, lessonId, signal).finally(() => this.opening.delete(key));
      this.opening.set(key, opening);
    }
    session = await opening;
    this.sessions.set(key, session);
    return { draft: session.draft, slides: session.slides };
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
      slides: slidesFrom(params),
      title: "",
      pending: null,
      timer: null,
      running: Promise.resolve(),
    } satisfies Session;
  }

  /** The builder changed the lesson's slides: save them shortly. */
  change(courseId: string, lessonId: string, slides: AnySlide[], title: string) {
    const session = this.sessions.get(`${courseId}/${lessonId}`);
    if (!session) return;
    session.slides = slides;
    session.pending = slides;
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

  private async save(session: Session) {
    const slides = session.pending;
    if (!slides) return;
    session.pending = null;
    try {
      const base = `${ROOT}${encodeURIComponent(session.draft)}/`;
      const params = presentationParams(session.params, slides);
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
      // Not saved: the slides stay pending, so the next change or leaving the lesson retries.
      session.pending ??= slides;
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
      if (!session.pending) continue;
      if (session.timer) clearTimeout(session.timer);
      session.timer = null;
      const params = presentationParams(session.params, session.pending);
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
