"use client";
import { OutboundLink } from "../../../outbound-link";
import Link from "next/link";
import { useEffect, useState } from "react";
import { InteractiveLesson } from "./interactive-lesson";
import { LessonDocument, LessonImage } from "./lesson-document";
import { LessonQuiz } from "./lesson-quiz";
import type { QuizDefinition } from "../../../../lib/domain/academy-assessment";
export { LessonQuiz } from "./lesson-quiz";
import type { d1LearnerCourse } from "../../../../lib/server/academy-d1";
import { learnerState, type LearnerResult, type SaveState } from "./learner-state";
import "./learner.css";

type Course = NonNullable<Awaited<ReturnType<typeof d1LearnerCourse>>>;
export type LessonContent = {
  h5p?: boolean;
  h5pPublicationId?: string | null;
  assessment: QuizDefinition | null;
  resources: Array<{ id: string | number; name: string; href: string }>;
  questions: Array<{ id: number; title: string; answers: Array<{ id: number; title: string }> }>;
  article: string | null;
  interactions: Array<{
    id: string;
    kind: string;
    startMs: number;
    endMs: number;
    payload: Record<string, unknown>;
  }>;
};
type Note = {
  id: string;
  kind: "note" | "bookmark";
  timestampMs: number;
  body: string;
  version: number;
};
const timeLabel = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
async function read<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = (await response.json()) as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "Lesson unavailable");
  return result;
}
const lengthOf = (lesson: { lessonType: string; durationMs?: number | null }) =>
  lesson.lessonType === "video"
    ? lesson.durationMs
      ? timeLabel(lesson.durationMs / 1000)
      : "Video"
    : lesson.lessonType === "document"
      ? "PDF"
      : lesson.lessonType === "slides"
        ? "Slides"
        : lesson.lessonType === "quiz"
          ? "Questions"
          : lesson.lessonType === "infographic"
            ? "Image"
            : "Article";
const TABS = ["Overview", "Notes", "Transcript", "Resources", "Q&A", "Reviews"] as const;
type Tab = (typeof TABS)[number];

export function LessonPlayer({
  initial,
  initialLessonId,
}: {
  initial: Course;
  initialLessonId?: string;
}) {
  const [course, setCourse] = useState(initial);
  const lessons = course.course.modules.flatMap((module) => module.lessons);
  const [selected, setSelected] = useState(
    initialLessonId ||
      lessons.find((lesson) => lesson.progress.status !== "completed")?.id ||
      lessons[0]?.id,
  );
  const lesson = lessons.find((item) => item.id === selected) || lessons[0];
  const [tab, setTab] = useState<Tab>("Notes");
  const [content, setContent] = useState<LessonContent | null>(null);
  const [forum, setForum] = useState<{
    available: boolean;
    posts: Array<{ id: number; title: string; text: string }>;
  } | null>(null);
  const [question, setQuestion] = useState("");
  const [questionSent, setQuestionSent] = useState(false);
  const [cues, setCues] = useState<Array<{ start: number; end: number; text: string }>>([]);
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<Note | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [seek, setSeek] = useState<number | undefined>();
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [player, setPlayer] = useState<{
    save: SaveState;
    result: LearnerResult | null;
    lastSlide: boolean;
    message: string;
  }>({ save: "idle", result: null, lastSlide: false, message: "" });
  const [looping, setLooping] = useState<{ a: number; b: number } | null>(null);
  const [slow, setSlow] = useState(false);
  const h5pFrame = () =>
    document.querySelector<HTMLIFrameElement>('iframe[title="TNGO interactive lesson"]');
  const liveVideo = () => document.querySelector<HTMLVideoElement>(".lnStage video");
  const base = `/api/academy/learner/courses/${encodeURIComponent(course.course.id)}/lessons/${encodeURIComponent(lesson?.id ?? "")}`;
  const completed = lesson?.progress.status === "completed";
  const state = lesson
    ? learnerState({ lessonType: lesson.lessonType, h5p: lesson.h5p, completed }, player)
    : "video";

  useEffect(() => {
    let active = true;
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== h5pFrame()?.contentWindow)
        return;
      if (event.data?.type === "tngo-lesson-state") {
        const data = event.data as {
          save?: SaveState;
          result?: LearnerResult;
          lastSlide?: boolean;
          message?: string;
        };
        setPlayer((value) => ({
          save: data.save ?? value.save,
          result:
            data.save === "idle" || data.save === "saving" ? null : (data.result ?? value.result),
          lastSlide: typeof data.lastSlide === "boolean" ? data.lastSlide : value.lastSlide,
          message:
            typeof data.message === "string"
              ? data.message
              : data.save === "failed"
                ? value.message
                : "",
        }));
        return;
      }
      if (event.data?.type !== "tngo-lesson-result") return;
      // The player's message is a notification, never completion authority.
      void read<Course>(`/api/academy/learner/courses/${encodeURIComponent(course.course.id)}`)
        .then((value) => {
          if (active) setCourse(value);
        })
        .catch((reason) => {
          if (active) setError(reason instanceof Error ? reason.message : "Progress unavailable");
        });
    };
    window.addEventListener("message", receive);
    return () => {
      active = false;
      window.removeEventListener("message", receive);
    };
  }, [course.course.id]);
  useEffect(() => {
    let active = true;
    void Promise.all([
      read<LessonContent>(`${base}/content`),
      read<{ notes: Note[] }>(`${base}/notes`),
    ])
      .then(([details, annotations]) => {
        if (active) {
          setContent(details);
          setNotes(annotations.notes);
          setError("");
        }
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Lesson unavailable");
      });
    return () => {
      active = false;
    };
  }, [base]);
  useEffect(() => {
    let active = true;
    if (lesson?.lessonType === "video")
      void read<{ cues: Array<{ start: number; end: number; text: string }> }>(`${base}/captions`)
        .then((result) => {
          if (active) setCues(result.cues);
        })
        .catch(() => {
          if (active) setCues([]);
        });
    return () => {
      active = false;
    };
  }, [base, lesson?.lessonType]);
  useEffect(() => {
    let active = true;
    void read<NonNullable<typeof forum>>(`${base}/forum`)
      .then((value) => {
        if (active) setForum(value);
      })
      .catch(() => {
        if (active) setForum(null);
      });
    return () => {
      active = false;
    };
  }, [base]);
  // "Loop this part" repeats ten seconds from where the learner pressed it.
  useEffect(() => {
    const video = liveVideo();
    if (!video || !looping) return;
    const repeat = () => {
      if (video.currentTime >= looping.b) video.currentTime = looping.a;
    };
    video.addEventListener("timeupdate", repeat);
    return () => video.removeEventListener("timeupdate", repeat);
  }, [looping]);

  const command = (name: "retry" | "complete" | "retake") =>
    h5pFrame()?.contentWindow?.postMessage(
      { type: "tngo-lesson-command", command: name },
      window.location.origin,
    );
  const ask = async () => {
    setWorking(true);
    setError("");
    try {
      const result = await read<NonNullable<typeof forum>>(`${base}/forum`, {
        question,
        timestampMs: Math.round(seconds * 1000),
      });
      setForum(result);
      setQuestion("");
      setQuestionSent(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Question unavailable");
    } finally {
      setWorking(false);
    }
  };
  const select = (id: string) => {
    setSelected(id);
    setContent(null);
    setCues([]);
    setForum(null);
    setQuestionSent(false);
    setNotes([]);
    setSeconds(0);
    setSeek(undefined);
    setText("");
    setEditing(null);
    setPlayer({ save: "idle", result: null, lastSlide: false, message: "" });
    setLooping(null);
    setSlow(false);
  };
  const save = async (kind: "note" | "bookmark") => {
    setWorking(true);
    setError("");
    try {
      const target = kind === "note" ? editing : null;
      const result = await read<{ notes: Note[] }>(`${base}/notes`, {
        id: target?.id ?? crypto.randomUUID(),
        kind,
        timestampMs: target?.timestampMs ?? Math.round(seconds * 1000),
        body: kind === "note" ? text : "",
        version: target?.version ?? 0,
      });
      setNotes(result.notes);
      if (kind === "note") {
        setText("");
        setEditing(null);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Save failed");
    } finally {
      setWorking(false);
    }
  };
  const refresh = async () =>
    setCourse(
      await read<Course>(`/api/academy/learner/courses/${encodeURIComponent(course.course.id)}`),
    );
  const complete = async () => {
    setWorking(true);
    setError("");
    try {
      await read(`/api/academy/learner/courses/${encodeURIComponent(course.course.id)}/progress`, {
        lessonId: lesson.id,
      });
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Save failed");
    } finally {
      setWorking(false);
    }
  };
  const focus = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus(), 0);
  const openTab = (name: Tab, field?: string) => {
    setTab(name);
    if (field) focus(field);
  };

  if (!lesson) return null;
  const index = lessons.findIndex((item) => item.id === lesson.id);
  const previous = lessons[index - 1],
    next = lessons[index + 1];
  const chapters =
    content?.interactions
      .filter((item) => item.kind === "chapter" && typeof item.payload.title === "string")
      .map((item) => ({ title: String(item.payload.title), seconds: item.startMs / 1000 })) ?? [];
  const available: Record<Tab, boolean> = {
    Overview: true,
    Notes: true,
    Transcript: cues.length > 0,
    Resources: Boolean(content?.resources.length),
    "Q&A": Boolean(forum?.available),
    Reviews: true,
  };
  const done = lessons.filter((item) => item.progress.status === "completed").length;
  const percent = Math.round(course.enrollment.progressPercent);
  const isVideo = lesson.lessonType === "video";
  const canMarkComplete = !lesson.h5p && lesson.lessonType !== "quiz";
  const result = state === "quizPassed" || state === "quizFailed" ? player.result : null;
  const courseHref = `/academy/courses/${encodeURIComponent(course.course.slug)}`;
  const time = timeLabel(seconds);

  const panel = (name: Tab) => {
    switch (name) {
      case "Overview":
        return (
          <>
            <p className="lnText">{lesson.description || lesson.title}</p>
            {course.course.instructorName ? (
              <p className="tv-mono text-xs uppercase tracking-wider text-tv-muted">
                Instructor · <span className="text-white">{course.course.instructorName}</span>
              </p>
            ) : null}
          </>
        );
      case "Notes":
        return (
          <>
            <label className="lnLabel" htmlFor="lesson-note">
              {editing ? "Edit note" : `Note at ${time}`}
            </label>
            <textarea
              id="lesson-note"
              className="tv-input"
              placeholder="Write a note"
              value={text}
              maxLength={10000}
              onChange={(event) => setText(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="tv-btn-lime"
                disabled={working || !text.trim()}
                onClick={() => void save("note")}
              >
                Save note
              </button>
              {editing ? (
                <button
                  type="button"
                  className="tv-btn-ghost"
                  onClick={() => {
                    setEditing(null);
                    setText("");
                  }}
                >
                  Cancel
                </button>
              ) : null}
            </div>
            {notes.length ? (
              <ul className="lnNotes" aria-label="My notes">
                {notes.map((note) => (
                  <li key={note.id}>
                    <button
                      type="button"
                      className="tv-mono lnStamp"
                      aria-label={`Jump to ${timeLabel(note.timestampMs / 1000)}`}
                      onClick={() => setSeek(note.timestampMs / 1000)}
                    >
                      {timeLabel(note.timestampMs / 1000)}
                    </button>
                    <p>{note.kind === "bookmark" ? "Bookmark" : note.body}</p>
                    {note.kind === "note" ? (
                      <button
                        type="button"
                        className="lnLink"
                        aria-label="Edit note"
                        onClick={() => {
                          setEditing(note);
                          setText(note.body);
                          focus("lesson-note");
                        }}
                      >
                        Edit
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="lnEmpty">
                No notes yet. Notes and bookmarks you save on this lesson appear here.
              </p>
            )}
          </>
        );
      case "Transcript":
        return (
          <>
            <label className="lnLabel" htmlFor="lesson-transcript-search">
              Search transcript
            </label>
            <input
              id="lesson-transcript-search"
              className="tv-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <ol className="lnTranscript">
              {cues
                .filter((cue) => cue.text.toLowerCase().includes(query.toLowerCase()))
                .map((cue) => (
                  <li key={`${cue.start}:${cue.end}`}>
                    <button
                      type="button"
                      className="tv-mono lnStamp"
                      aria-current={seconds >= cue.start && seconds < cue.end ? "true" : undefined}
                      onClick={() => setSeek(cue.start)}
                    >
                      {timeLabel(cue.start)}
                    </button>
                    <span>{cue.text}</span>
                  </li>
                ))}
            </ol>
          </>
        );
      case "Resources":
        return (
          <ul className="lnResources">
            {content?.resources.map((resource) => (
              <li key={resource.id}>
                <OutboundLink section="academy" href={resource.href} target="_blank">
                  {resource.name}
                </OutboundLink>
              </li>
            ))}
          </ul>
        );
      case "Q&A":
        return forum?.available ? (
          <>
            <label className="lnLabel" htmlFor="lesson-question">
              Ask at {time}
            </label>
            <textarea
              id="lesson-question"
              className="tv-input"
              value={question}
              maxLength={10000}
              onChange={(event) => setQuestion(event.target.value)}
            />
            <div>
              <button
                type="button"
                className="tv-btn-lime"
                disabled={working || !question.trim()}
                onClick={() => void ask()}
              >
                Ask instructor
              </button>
            </div>
            {questionSent ? (
              <p role="status" className="text-sm text-tv-lime">
                Question sent to the instructor.
              </p>
            ) : null}
            {forum.posts.map((post) => (
              <article key={post.id} className="lnPost">
                <h3>{post.title}</h3>
                <p>{post.text}</p>
              </article>
            ))}
          </>
        ) : null;
      case "Reviews":
        return course.enrollment.status === "completed" ? (
          <CompletedCourseReview courseId={course.course.id} />
        ) : (
          <p className="lnEmpty">Reviews open when you complete the course.</p>
        );
    }
  };

  return (
    <main className="tv-surface lnPage" id="main-content">
      <header className="border-b border-tv-line bg-tv-panel">
        <div className="tv-container lnBar">
          <Link href={courseHref} className="lnBack" aria-label={`Back to ${course.course.title}`}>
            <span aria-hidden="true">←</span>
            <span className="lnCourseTitle">{course.course.title}</span>
          </Link>
          <div className="lnProgress">
            <div
              role="progressbar"
              aria-label="Course progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="lnTrack"
            >
              <span style={{ width: `${percent}%` }} />
            </div>
            <span className="tv-mono text-xs text-tv-muted">
              {done} of {lessons.length} lessons complete · {percent}%
            </span>
          </div>
          {course.enrollment.certificateId ? (
            <Link
              href={`/academy/certificates/${encodeURIComponent(course.enrollment.certificateId)}`}
              className="tv-btn-ghost"
            >
              Your certificate
            </Link>
          ) : null}
        </div>
      </header>

      <div className="tv-container lnGrid">
        <div className="lnMain">
          <div className="lnStage" hidden={Boolean(result)} aria-label={lesson.title}>
            {lesson.h5p && (
              <iframe
                key={lesson.id}
                title="TNGO interactive lesson"
                src={`${base}/h5p/player`}
                allow="fullscreen; picture-in-picture"
              />
            )}
            {!lesson.h5p && isVideo && (
              <InteractiveLesson
                key={lesson.id}
                title={lesson.title}
                courseId={course.course.id}
                lessonId={lesson.id}
                base={base}
                interactions={content?.interactions ?? []}
                onTimeChange={setSeconds}
                onSeek={setSeek}
                seekTo={seek}
                chapters={chapters}
                notes={notes.map((note) => note.timestampMs / 1000)}
              />
            )}
            {!lesson.h5p && ["document", "slides"].includes(lesson.lessonType) && (
              <LessonDocument
                key={lesson.id}
                source={`${base}/file`}
                title={lesson.title}
                slides={lesson.lessonType === "slides"}
              />
            )}
            {lesson.lessonType === "infographic" && (
              <LessonImage key={lesson.id} source={`${base}/file`} title={lesson.title} />
            )}
            {lesson.lessonType === "article" && content?.article && (
              <div className="lnArticle">
                <p className="acArticle">{content.article}</p>
              </div>
            )}
            {!lesson.h5p && lesson.lessonType === "quiz" && content && (
              <LessonQuiz
                key={lesson.id}
                assessment={content.assessment}
                endpoint={`${base}/content`}
                onPassed={() => void refresh()}
              />
            )}
          </div>

          {result ? (
            <section className="lnResult" aria-labelledby="lesson-result">
              <p className="tv-mono text-[11px] font-semibold uppercase tracking-wider text-tv-lime">
                Quiz result
              </p>
              <h2 id="lesson-result">{result.passed ? "Passed" : "Not passed"}</h2>
              <dl>
                <div>
                  <dt>Score</dt>
                  <dd className="tv-mono">Score {Math.round(result.score)}%</dd>
                </div>
                {result.passMark !== undefined ? (
                  <div>
                    <dt>Pass mark</dt>
                    <dd className="tv-mono">Pass mark {result.passMark}%</dd>
                  </div>
                ) : null}
                {result.attemptsRemaining !== undefined ? (
                  <div>
                    <dt>Attempts</dt>
                    <dd className="tv-mono">
                      {result.attemptsRemaining}{" "}
                      {result.attemptsRemaining === 1 ? "attempt" : "attempts"} remaining
                    </dd>
                  </div>
                ) : null}
              </dl>
              <div className="flex flex-wrap gap-2">
                {!result.passed ? (
                  <button
                    type="button"
                    className="tv-btn-lime"
                    disabled={result.attemptsRemaining === 0}
                    onClick={() => {
                      command("retake");
                      setPlayer({ save: "idle", result: null, lastSlide: false, message: "" });
                    }}
                  >
                    Retry
                  </button>
                ) : null}
                {next ? (
                  <button
                    type="button"
                    className={result.passed ? "tv-btn-lime" : "tv-btn-ghost"}
                    onClick={() => select(next.id)}
                  >
                    Continue
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}

          {state === "resultSaveRetry" ? (
            <div className="lnNotice" role="alert">
              <p>{player.message || error || "Your result wasn't saved."}</p>
              <button type="button" className="tv-btn-lime" onClick={() => command("retry")}>
                Retry saving result
              </button>
            </div>
          ) : null}
          {state === "slidesComplete" ? (
            <div className="lnNotice" role="status">
              <p>That was the last slide.</p>
              <button
                type="button"
                className="tv-btn-lime"
                disabled={working}
                onClick={() => command("complete")}
              >
                Complete lesson
              </button>
            </div>
          ) : null}

          <div className="lnHead">
            <p className="tv-mono text-[11px] font-semibold uppercase tracking-wider text-tv-lime">
              Lesson {index + 1} of {lessons.length} · {lengthOf(lesson)}
            </p>
            <h1>{lesson.title}</h1>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="tv-btn-ghost"
                disabled={!previous}
                onClick={() => previous && select(previous.id)}
              >
                Previous
              </button>
              {canMarkComplete ? (
                <button
                  type="button"
                  className="tv-btn-lime"
                  disabled={completed || working}
                  onClick={() => void complete()}
                >
                  {completed ? "Lesson complete" : "Mark complete"}
                </button>
              ) : null}
              <button
                type="button"
                className="tv-btn-ghost"
                disabled={!next}
                onClick={() => next && select(next.id)}
              >
                Next
              </button>
            </div>
          </div>

          <div className="lnTools" role="group" aria-label="Lesson tools">
            <button
              type="button"
              className="tv-chip"
              onClick={() => openTab("Notes", "lesson-note")}
            >
              + Note at {time}
            </button>
            <button
              type="button"
              className="tv-chip"
              disabled={working}
              onClick={() => void save("bookmark")}
              aria-label={`Bookmark at ${time}`}
            >
              Bookmark
            </button>
            <button
              type="button"
              className="tv-chip"
              disabled={!forum?.available}
              onClick={() => openTab("Q&A", "lesson-question")}
            >
              Ask instructor
            </button>
            {isVideo ? (
              <>
                <button
                  type="button"
                  className="tv-chip"
                  aria-pressed={Boolean(looping)}
                  onClick={() => {
                    const element = liveVideo();
                    if (!element) return;
                    setLooping(
                      looping ? null : { a: element.currentTime, b: element.currentTime + 10 },
                    );
                  }}
                >
                  Loop this part
                </button>
                <button
                  type="button"
                  className="tv-chip"
                  aria-pressed={slow}
                  onClick={() => {
                    const element = liveVideo();
                    if (!element) return;
                    element.playbackRate = slow ? 1 : 0.25;
                    setSlow(!slow);
                  }}
                >
                  Slow motion
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="tv-chip"
              disabled={!forum?.available}
              onClick={() => {
                setQuestion(`Problem with this lesson at ${time}: `);
                openTab("Q&A", "lesson-question");
              }}
            >
              Report a problem
            </button>
          </div>

          <div className="lnTabs" role="tablist" aria-label="Lesson details">
            {TABS.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                id={`lesson-tab-${name}`}
                aria-selected={tab === name}
                aria-controls="lesson-panel"
                disabled={!available[name]}
                className="lnTab"
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <div
            className="lnPanel"
            role="tabpanel"
            id="lesson-panel"
            aria-labelledby={`lesson-tab-${tab}`}
          >
            {panel(available[tab] ? tab : "Notes")}
          </div>
          {error && state !== "resultSaveRetry" ? (
            <p className="lnError" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <aside className="lnOutline" id="course-content" aria-labelledby="course-content-heading">
          <h2 id="course-content-heading">Course content</h2>
          {course.course.modules.map((module) => {
            const moduleDone = module.lessons.filter(
              (item) => item.progress.status === "completed",
            ).length;
            const minutes = Math.max(
              1,
              Math.round(
                module.lessons.reduce((total, item) => total + (item.durationMs ?? 0), 0) / 60000,
              ),
            );
            return (
              <section key={module.id} className="lnModule">
                <h3>{module.title}</h3>
                <p className="tv-mono text-[11px] text-tv-muted">
                  {moduleDone} of {module.lessons.length} lessons · {minutes} min
                </p>
                <ol>
                  {module.lessons.map((item) => {
                    const itemDone = item.progress.status === "completed";
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="lnLesson"
                          aria-current={item.id === lesson.id ? "true" : undefined}
                          onClick={() => select(item.id)}
                          aria-label={`${item.title}${itemDone ? " · completed" : ""}`}
                        >
                          <span
                            className="lnMark"
                            data-done={itemDone ? "true" : undefined}
                            aria-hidden="true"
                          >
                            {itemDone ? "✓" : ""}
                          </span>
                          <span className="lnLessonTitle">{item.title}</span>
                          <span className="tv-mono text-[11px] text-tv-muted">
                            {lengthOf(item)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </aside>
      </div>
    </main>
  );
}

function CompletedCourseReview({ courseId }: { courseId: string }) {
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  return (
    <form
      className="lnReview"
      onSubmit={(event) => {
        event.preventDefault();
        void read(`/api/academy/courses/${encodeURIComponent(courseId)}/reviews`, { rating, body })
          .then(() => setMessage("Review saved."))
          .catch((reason) =>
            setMessage(reason instanceof Error ? reason.message : "Review unavailable"),
          );
      }}
    >
      <label className="lnLabel" htmlFor="course-review-rating">
        Rating
      </label>
      <select
        id="course-review-rating"
        className="tv-select"
        value={rating}
        onChange={(event) => setRating(Number(event.target.value))}
      >
        {[5, 4, 3, 2, 1].map((value) => (
          <option key={value} value={value}>
            {value} of 5
          </option>
        ))}
      </select>
      <label className="lnLabel" htmlFor="course-review-body">
        Review
      </label>
      <textarea
        id="course-review-body"
        className="tv-input"
        value={body}
        maxLength={2000}
        onChange={(event) => setBody(event.target.value)}
      />
      <div>
        <button type="submit" className="tv-btn-lime">
          Save review
        </button>
      </div>
      {message ? (
        <p role="status" className="text-sm text-tv-muted">
          {message}
        </p>
      ) : null}
    </form>
  );
}
