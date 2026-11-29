"use client";
import { useEffect, useMemo, useState } from "react";
import type { studioCourse, studioAnalytics } from "../../lib/server/academy-d1-studio";
import "./course-workspace.css";
import { H5pReview } from "./h5p-review";
import { H5pLessonEditor } from "./h5p-editor";
import {
  FigmaLayoutView,
  type Device,
  type RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { DEVICES } from "../figma-layouts/bind";
import {
  studioEditorBindings,
  studioHomeBindings,
  studioSlot,
  studioState,
  type EditorSession,
  type StudioState,
} from "./studio-frames";
type Course = Awaited<ReturnType<typeof studioCourse>>;
type Analytics = Awaited<ReturnType<typeof studioAnalytics>>;
type Student = {
  id: string;
  partner_id: [string, string];
  completion: number;
  member_status: string;
};
async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`/api/academy-studio/workspace${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const result = (await response.json()) as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "Course Studio unavailable");
  return result;
}
// Each approved lesson-editing frame loads when the editor first enters that state.
const frames: Record<StudioState, () => Promise<{ default: unknown }>> = {
  slides: () => import("../figma-layouts/data/course-studio--studio-slides.json"),
  quiz: () => import("../figma-layouts/data/course-studio--studio-quiz.json"),
  interactiveVideo: () =>
    import("../figma-layouts/data/course-studio--studio-interactiveVideo.json"),
  imageUpload: () => import("../figma-layouts/data/course-studio--studio-imageUpload.json"),
  saveConflict: () => import("../figma-layouts/data/course-studio--studio-saveConflict.json"),
  ownershipRevoked: () =>
    import("../figma-layouts/data/course-studio--studio-ownershipRevoked.json"),
  sessionClosed: () => import("../figma-layouts/data/course-studio--studio-sessionClosed.json"),
};
const CHANNELS = [
  ["firearms-101", "Firearms 101"],
  ["skills-and-training", "Skills and Training"],
  ["gunsmith", "Gunsmith"],
  ["sport-shooting", "Sport Shooting"],
  ["advanced-skills", "Advanced Skills"],
];
const KINDS: Record<string, string> = {
  video: "Video",
  slides: "Slides",
  quiz: "Quiz",
  document: "Document",
  download: "Download",
  section: "Section",
};
const lengthOf = (kind: string, hours: number) =>
  kind === "video"
    ? hours > 0
      ? `${Math.floor(hours * 60)}:${String(Math.round(hours * 3600) % 60).padStart(2, "0")}`
      : "Video"
    : kind === "document" || kind === "download"
      ? "PDF"
      : kind === "slides"
        ? "Slides"
        : kind === "quiz"
          ? "Questions"
          : kind;
const idle: EditorSession = { state: "idle", upload: "none", message: "" };

export default function CourseWorkspace({
  initialCourseId,
  initialLessonId = "",
  homeFrames,
}: {
  initialCourseId: string;
  initialLessonId?: string;
  homeFrames: RouteLayouts;
}) {
  const [courses, setCourses] = useState<Array<{ id: string; name: string }>>([]);
  const [selected, setSelected] = useState(initialCourseId || "");
  const [course, setCourse] = useState<Course | null>(null);
  const [lessonId, setLessonId] = useState("");
  const [tab, setTab] = useState(initialLessonId ? "Lesson editor" : "Outline");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 7) + "-01");
  const [session, setSession] = useState<EditorSession>(idle);
  const [adding, setAdding] = useState<string | null>(null);
  const [addName, setAddName] = useState("");
  const [channel, setChannel] = useState("firearms-101");
  const [addKind, setAddKind] = useState("slides");
  const [loaded, setLoaded] = useState<Partial<Record<StudioState, RouteLayouts>>>({});
  const [shown, setShown] = useState<StudioState | null>(null);
  useEffect(() => {
    let active = true;
    void api<{ courses: Array<{ id: string; name: string }> }>("")
      .then((result) => {
        if (active) {
          setCourses(result.courses);
          setSelected((value) => value || result.courses[0]?.id || "");
        }
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    void api<Course>(`?course=${encodeURIComponent(selected)}`)
      .then((result) => {
        if (active) {
          setCourse(result);
          setPrice(result.product ? String(result.product.list_price) : "");
          const first =
            result.lessons.find((item) => item.id === initialLessonId) ?? result.lessons[0];
          setLessonId(first?.id ?? "");
          setTitle(first?.name ?? "");
          setError("");
        }
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  useEffect(() => {
    if (!selected || !["Students", "Analytics"].includes(tab)) return;
    let active = true;
    if (tab === "Students")
      void api<{ students: Student[] }>(`?course=${encodeURIComponent(selected)}&view=students`)
        .then((result) => {
          if (active) setStudents(result.students);
        })
        .catch((reason) => {
          if (active) setError(reason.message);
        });
    else
      void api<Analytics>(`?course=${encodeURIComponent(selected)}&view=analytics&from=${from}`)
        .then((result) => {
          if (active) setAnalytics(result);
        })
        .catch((reason) => {
          if (active) setError(reason.message);
        });
    return () => {
      active = false;
    };
  }, [selected, tab, from]);
  const reload = () =>
    void api<Course>(`?course=${encodeURIComponent(selected)}`)
      .then(setCourse)
      .catch((reason) => setError(reason.message));
  // Every change carries the course version it was made from; adds carry a request id so a
  // retried request never adds twice.
  const mutate = async (body: Record<string, unknown>) => {
    if (!course) return;
    setWorking(true);
    setError("");
    try {
      const result = await api<Course>(`?course=${encodeURIComponent(selected)}`, {
        ...body,
        version: course.version,
        ...(["add", "section"].includes(String(body.action))
          ? { requestId: crypto.randomUUID() }
          : {}),
      });
      setCourse(result);
      return result;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Save failed");
      if (reason instanceof Error && /changed/i.test(reason.message)) reload();
    } finally {
      setWorking(false);
    }
  };
  const create = async () => {
    setWorking(true);
    setError("");
    try {
      const result = await api<Course>("", {
        action: "create",
        name: addName,
        channel,
        requestId: crypto.randomUUID(),
      });
      setAdding(null);
      setAddName("");
      setSelected(result.channel.id);
      setCourses((await api<{ courses: Array<{ id: string; name: string }> }>("")).courses);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Course unavailable");
    } finally {
      setWorking(false);
    }
  };
  const add = async () => {
    if (!adding) return;
    if (adding === "course") return create();
    const category = adding === "lesson-kind" ? addKind : adding;
    const result = await mutate(
      adding === "section"
        ? { action: "section", name: addName }
        : { action: "add", name: addName, category },
    );
    if (result) {
      setAdding(null);
      setAddName("");
      if (adding !== "section") {
        const added = result.lessons.at(-1);
        if (added) choose(added.id, result);
      }
    }
  };
  const move = (id: string, target: number) => {
    if (!course) return;
    const ids = course.lessons.map((lesson) => lesson.id);
    ids.splice(ids.indexOf(id), 1);
    ids.splice(Math.max(0, target), 0, id);
    void mutate({ action: "reorder", ids });
  };
  const choose = (id: string, source = course) => {
    setLessonId(id);
    setTitle(source?.lessons.find((item) => item.id === id)?.name ?? "");
    setSession(idle);
  };
  const intro = course?.lessons.find((lesson) => lesson.tags.includes("intro"));
  const lesson = course?.lessons.find((item) => item.id === lessonId);
  const editable = Boolean(
    lesson &&
    ["slides", "quiz", "video"].includes(lesson.slide_category) &&
    (lesson.slide_category !== "video" || lesson.videoReady) &&
    !lesson.tags.includes("intro"),
  );
  const editing = Boolean(course && lesson && !["Outline", "Pricing"].includes(tab));
  const state = studioState(lesson?.slide_category, session);
  useEffect(() => {
    let active = true;
    if (!editing || loaded[state]) return;
    void frames[state]().then((module) => {
      if (!active) return;
      setLoaded((value) => ({ ...value, [state]: module.default as RouteLayouts }));
      setShown(state);
    });
    return () => {
      active = false;
    };
  }, [editing, state, loaded]);
  const editorFrames = loaded[state] ?? (shown ? loaded[shown] : undefined);
  const mode = editing && tab === "Lesson editor" && editable ? "editor" : "panel";

  const settings = lesson && (
    <div className="figmaPanel figmaStudioPanel">
      <h2>{lesson.name}</h2>
      {course!.sections.length > 0 && (
        <label>
          Section
          <select
            value={lesson.sectionId ?? ""}
            disabled={working || lesson.tags.includes("intro")}
            onChange={(e) =>
              void mutate({
                action: "assign-section",
                lessonId: lesson.id,
                sectionId: e.target.value,
              })
            }
          >
            <option value="" disabled>
              Section
            </option>
            {course!.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="osCheck">
        <input
          type="checkbox"
          checked={Boolean(lesson.is_preview)}
          disabled={working || lesson.tags.includes("intro")}
          onChange={(event) =>
            void mutate({ action: "preview", lessonId: lesson.id, free: event.target.checked })
          }
        />
        Free lesson
      </label>
      {["document", "download"].includes(lesson.slide_category) && (
        <LessonFileUpload courseId={selected} lessonId={lesson.id} onComplete={reload} />
      )}
      {lesson.slide_category === "video" && (
        <IntroUpload asIntro={false} courseId={selected} lessonId={lesson.id} onComplete={reload} />
      )}
      {lesson.slide_category === "video" && (
        <button
          type="button"
          disabled={working}
          onClick={() => void mutate({ action: "intro", lessonId: lesson.id })}
        >
          Use as intro
        </button>
      )}
      {editable && tab !== "Lesson editor" && (
        <button type="button" onClick={() => setTab("Lesson editor")}>
          Open lesson editor
        </button>
      )}
    </div>
  );
  const reviews = course?.pendingH5pReviews ?? [];
  const panel =
    tab === "Students" ? (
      <div className="figmaPanel figmaStudioPanel">
        <h2>Students</h2>
        {students.length ? (
          students.map((student) => (
            <div key={student.id} className="osStudent">
              <span>{student.partner_id[1]}</span>
              <progress
                max={100}
                value={student.completion}
                aria-label={`${student.partner_id[1]} progress`}
              />
              <span>{Math.round(student.completion)}%</span>
            </div>
          ))
        ) : (
          <p>No students yet.</p>
        )}
      </div>
    ) : tab === "Analytics" ? (
      <div className="figmaPanel figmaStudioPanel">
        <label>
          Period
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        {analytics && (
          <>
            <div className="osMetrics">
              {analytics.currency && (
                <article>
                  <h3>Revenue · period</h3>
                  <strong>
                    {new Intl.NumberFormat("en", {
                      style: "currency",
                      currency: analytics.currency,
                    }).format(analytics.revenue)}
                  </strong>
                </article>
              )}
              <article>
                <h3>Enrolments · period</h3>
                <strong>{analytics.enrolments}</strong>
              </article>
              <article>
                <h3>Active students</h3>
                <strong>{analytics.activeStudents}</strong>
              </article>
              {analytics.currency && (
                <article>
                  <h3>Refunds · period</h3>
                  <strong>
                    {new Intl.NumberFormat("en", {
                      style: "currency",
                      currency: analytics.currency,
                    }).format(analytics.refunds)}
                  </strong>
                </article>
              )}
              {analytics.averageRating !== null && (
                <article>
                  <h3>Average rating · period</h3>
                  <strong>{analytics.averageRating.toFixed(1)}</strong>
                </article>
              )}
            </div>
            <section className="osPanel osFunnel">
              <h2>Funnel · period</h2>
              <div>
                <article>
                  <h3>Intro views</h3>
                  <strong>{analytics.introViews}</strong>
                </article>
                <article>
                  <h3>Free lesson views</h3>
                  <strong>{analytics.freeLessonViews}</strong>
                  {analytics.introViews > 0 && (
                    <p>
                      {((analytics.freeLessonViews / analytics.introViews) * 100).toFixed(1)}%
                      conversion
                    </p>
                  )}
                </article>
                <article>
                  <h3>Purchases</h3>
                  <strong>{analytics.purchases}</strong>
                  {analytics.freeLessonViews > 0 && (
                    <p>
                      {((analytics.purchases / analytics.freeLessonViews) * 100).toFixed(1)}%
                      conversion
                    </p>
                  )}
                </article>
              </div>
            </section>
            <div className="osAnalyticsRows">
              <section className="osPanel">
                <h2>Drop-off by lesson</h2>
                {analytics.lessons.map((item) => (
                  <div key={item.id} className="osMetricRow">
                    <span>{item.title}</span>
                    <progress
                      value={item.completed}
                      max={Math.max(1, item.viewed)}
                      aria-label={item.title}
                    />
                    <span>
                      {item.completed} / {item.viewed}
                    </span>
                  </div>
                ))}
              </section>
              <section className="osPanel">
                <h2>Quiz pass rate</h2>
                {analytics.lessons
                  .filter((item) => item.passRate !== null)
                  .map((item) => (
                    <div className="osMetricRow" key={item.id}>
                      <span>{item.title}</span>
                      <progress value={item.passRate!} max={100} aria-label={item.title} />
                      <span>{Math.round(item.passRate!)}%</span>
                    </div>
                  ))}
              </section>
            </div>
          </>
        )}
      </div>
    ) : (
      settings
    );
  const live =
    mode === "editor" && lesson ? (
      <div className="figmaStudioLive">
        {reviews
          .filter((review) => review.lessonId === lesson.id)
          .map((review) => (
            <H5pReview key={review.id} draftId={review.id} lessonTitle={review.title} />
          ))}
        {session.upload !== "none" && (
          <p role="status">
            {session.upload === "started"
              ? "Uploading image"
              : session.upload === "failed"
                ? "Image upload failed"
                : "Image uploaded"}
          </p>
        )}
        <H5pLessonEditor
          key={lesson.id}
          courseId={selected}
          lessonId={lesson.id}
          onState={(next: {
            state?: EditorSession["state"];
            upload?: EditorSession["upload"];
            message?: string;
          }) =>
            setSession((value) => ({
              state: next.state ?? value.state,
              upload: next.upload === "started" ? "started" : (next.upload ?? value.upload),
              message: next.message ?? value.message,
            }))
          }
        />
      </div>
    ) : (
      panel
    );
  const addDialog = adding && (
    <form
      className="figmaSheet figmaStudioDialog"
      role="dialog"
      aria-label={adding === "course" ? "New course" : `Add ${KINDS[adding] ?? adding}`}
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <header>
        <h2>
          {adding === "course"
            ? "New course"
            : adding === "section"
              ? "Add section"
              : adding === "lesson-kind"
                ? "Add lesson"
                : `Add ${KINDS[adding]?.toLowerCase() ?? ""} lesson`}
        </h2>
        <button type="button" onClick={() => setAdding(null)}>
          Cancel
        </button>
      </header>
      <label>
        {adding === "course"
          ? "Course title"
          : adding === "section"
            ? "Section title"
            : "Lesson title"}
        <input
          autoFocus
          required
          maxLength={200}
          value={addName}
          onChange={(event) => setAddName(event.target.value)}
        />
      </label>
      {adding === "course" && (
        <label>
          Channel
          <select value={channel} onChange={(event) => setChannel(event.target.value)}>
            {CHANNELS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {adding === "lesson-kind" && (
        <label>
          Lesson type
          <select value={addKind} onChange={(event) => setAddKind(event.target.value)}>
            {Object.entries(KINDS)
              .filter(([id]) => id !== "section")
              .map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </select>
        </label>
      )}
      <button disabled={working || !addName.trim()}>
        {adding === "course" ? "Create course" : "Add"}
      </button>
    </form>
  );

  const homeBindings = useMemo(
    () =>
      studioHomeBindings(
        homeFrames,
        {
          hasCourse: Boolean(course),
          working,
          lessonSelected: Boolean(lesson),
          rows: (course?.lessons ?? []).map((item) => ({
            id: item.id,
            text: `${course?.sections.find((s) => s.id === item.sectionId)?.title ?? (item.tags.includes("intro") ? "Intro" : "Course")}  ·  ${item.name}  ·  ${KINDS[item.slide_category] ?? item.slide_category}  ·  ${item.is_preview ? "Free" : "Paid"}`,
          })),
        },
        {
          create: () => {
            setAdding("course");
            setAddName("");
          },
          saveDraft: () => {
            if (lesson && title.trim() && title !== lesson.name)
              void mutate({ action: "rename", lessonId: lesson.id, name: title });
          },
          addSection: () => {
            setAdding("section");
            setAddName("");
          },
          addLesson: () => {
            setAdding("lesson-kind");
            setAddName("");
          },
          savePrice: () => void mutate({ action: "pricing", price: Number(price) }),
        },
        {
          course: (
            <select
              className="figmaStudioInput"
              aria-label="Course"
              value={selected}
              disabled={working}
              onChange={(event) => {
                setSelected(event.target.value);
                setCourse(null);
                setStudents([]);
                setAnalytics(null);
                setSession(idle);
              }}
            >
              <option value="" disabled>
                {courses.length ? "Choose a course" : "No courses yet"}
              </option>
              {courses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ),
          title: (
            <input
              className="figmaStudioInput"
              aria-label="Lesson title"
              maxLength={200}
              disabled={!lesson}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          ),
          type: (
            <select
              className="figmaStudioInput"
              aria-label="Lesson type"
              disabled
              value={lesson?.slide_category ?? ""}
            >
              <option value="">{lesson ? "" : "Choose a lesson"}</option>
              {Object.entries(KINDS)
                .filter(([id]) => id !== "section")
                .map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
            </select>
          ),
          intro: (
            <div className="figmaStudioInput">
              {course ? (
                <IntroUpload
                  courseId={selected}
                  lessonId={lesson?.slide_category === "video" ? lesson.id : undefined}
                  onComplete={reload}
                />
              ) : null}
              {intro && <span>{intro.name}</span>}
            </div>
          ),
          media: settings ?? (
            <div className="figmaPanel figmaStudioPanel">
              <p>
                {course
                  ? "Choose a lesson from the outline."
                  : "Create or choose a course to begin."}
              </p>
            </div>
          ),
          price: (
            <input
              className="figmaStudioInput"
              aria-label="Price · USD"
              type="number"
              min={0}
              step="0.01"
              disabled={!course}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          ),
          paywall: (
            <div className="figmaStudioInput figmaStudioChecks">
              <label className="osCheck">
                <input
                  type="checkbox"
                  disabled={!course || working}
                  checked={Boolean(course?.channel.first_lesson_free)}
                  onChange={(event) =>
                    void mutate({ action: "first-free", free: event.target.checked })
                  }
                />
                First lesson free
              </label>
              <label className="osCheck">
                <input
                  type="checkbox"
                  disabled={!course || working}
                  checked={Boolean(course?.channel.free_requires_signin)}
                  onChange={(event) =>
                    void mutate({ action: "signin", required: event.target.checked })
                  }
                />
                Sign-in for free lessons
              </label>
            </div>
          ),
          row: (id: string, text: string) => {
            const index = course?.lessons.findIndex((item) => item.id === id) ?? -1;
            return (
              <div className="figmaStudioRow">
                <button
                  type="button"
                  className="figmaBoundButton"
                  aria-current={id === lessonId ? "true" : undefined}
                  onClick={() => {
                    choose(id);
                    setTab("Lesson editor");
                  }}
                >
                  {text}
                </button>
                <span>
                  <button
                    type="button"
                    disabled={working || index <= 0}
                    aria-label="Move up"
                    onClick={() => move(id, index - 1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={working || index < 0 || index === (course?.lessons.length ?? 0) - 1}
                    aria-label="Move down"
                    onClick={() => move(id, index + 1)}
                  >
                    ↓
                  </button>
                </span>
              </div>
            );
          },
          // eslint-disable-next-line react-hooks/exhaustive-deps
        },
      ),
    [homeFrames, course, courses, selected, lesson, title, price, working, lessonId, intro],
  );

  const editorBindings = useMemo(
    () =>
      !editorFrames || !course
        ? {}
        : studioEditorBindings(
            editorFrames,
            {
              courseTitle: course.channel.name,
              published: course.channel.is_published,
              owner: course.isOwner,
              working,
              tab,
              firstLessonFree: Boolean(course.channel.first_lesson_free),
              signInRequired: Boolean(course.channel.free_requires_signin),
              selectedFree: lesson ? Boolean(lesson.is_preview) : null,
              previewHref: lesson
                ? `/academy/courses/${encodeURIComponent(course.channel.slug)}/preview/${encodeURIComponent(lesson.id)}`
                : null,
              sections: course.sections.map((section) => ({
                id: section.id,
                title: section.title,
              })),
              lessons: course.lessons.map((item) => ({
                id: item.id,
                title: item.name,
                kind: item.slide_category,
                length: lengthOf(item.slide_category, item.completion_time),
                free: Boolean(item.is_preview),
                sectionId: item.sectionId ?? null,
                selected: item.id === lessonId,
              })),
              session,
            },
            {
              tab: setTab,
              select: choose,
              publish: () =>
                void mutate({ action: course.channel.is_published ? "unpublish" : "publish" }),
              add: (kind: string) => {
                setAdding(kind);
                setAddName("");
              },
              firstFree: () =>
                void mutate({ action: "first-free", free: !course.channel.first_lesson_free }),
              markFree: () => {
                if (lesson)
                  void mutate({ action: "preview", lessonId: lesson.id, free: !lesson.is_preview });
              },
              signIn: () =>
                void mutate({ action: "signin", required: !course.channel.free_requires_signin }),
              dismissUpload: () => setSession((value) => ({ ...value, upload: "none" })),
            },
            {
              intro: (
                <IntroUpload
                  courseId={selected}
                  lessonId={lesson?.slide_category === "video" ? lesson.id : undefined}
                  onComplete={reload}
                />
              ),
              addButton: (label: string, kind: string | null) => (
                <button
                  type="button"
                  className="figmaBoundButton figmaStudioText"
                  disabled={!kind || working}
                  aria-label={kind ? `Add ${label}` : `${label} is not available yet`}
                  onClick={() => {
                    if (kind) {
                      setAdding(kind);
                      setAddName("");
                    }
                  }}
                >
                  {label}
                </button>
              ),
              inspector: settings ?? <div className="figmaPanel figmaStudioPanel" />,
              builders: (
                <div className="figmaPanel figmaStudioPanel">
                  <h2>Lesson reviews</h2>
                  {reviews.length ? (
                    reviews.map((review) => (
                      <H5pReview key={review.id} draftId={review.id} lessonTitle={review.title} />
                    ))
                  ) : (
                    <p>No lessons are waiting for review.</p>
                  )}
                  <p>
                    Add slides, questions, hotspots and a second video at any point in the video
                    from the editor&apos;s toolbar.
                  </p>
                </div>
              ),
              // eslint-disable-next-line react-hooks/exhaustive-deps
            },
          ),
    [editorFrames, course, lesson, lessonId, tab, working, session, reviews, selected],
  );

  const nodes = editorFrames
    ? (Object.fromEntries(
        DEVICES.map((device) => [device, studioSlot(editorFrames, device, mode)]),
      ) as Partial<Record<Device, string>>)
    : {};
  return (
    <>
      {editing && editorFrames ? (
        <FigmaLayoutView
          layouts={editorFrames}
          bindings={editorBindings}
          overlay={{ nodes, element: live, label: lesson?.name }}
        />
      ) : (
        <FigmaLayoutView layouts={homeFrames} bindings={homeBindings} />
      )}
      {addDialog}
      {error && (
        <p className="figmaExactStatus" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function IntroUpload({
  courseId,
  lessonId,
  onComplete,
  asIntro = true,
}: {
  courseId: string;
  lessonId?: string;
  onComplete: () => void;
  asIntro?: boolean;
}) {
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    setUploading(true);
    setMessage("");
    try {
      const duration = await new Promise<number>((resolve, reject) => {
        const video = document.createElement("video");
        const url = URL.createObjectURL(file);
        video.preload = "metadata";
        video.onloadedmetadata = () => {
          resolve(video.duration);
          URL.revokeObjectURL(url);
        };
        video.onerror = () => {
          reject(new Error("Video unavailable"));
          URL.revokeObjectURL(url);
        };
        video.src = url;
      });
      if (!(duration > 0 && (!asIntro || duration <= 120)))
        throw new Error("Intro must be two minutes or less");
      const created = await api<{ id: string; url: string }>(`/upload?course=${courseId}`, {
        lessonId,
        asIntro,
      });
      const sent = await fetch(created.url, { method: "PUT", body: file });
      if (!sent.ok) throw new Error("Upload failed");
      for (let attempt = 0; attempt < 60; attempt++) {
        const result = await api<{ ready: boolean }>(`/upload?course=${courseId}`, {
          lessonId,
          uploadId: created.id,
          asIntro,
        });
        if (result.ready) {
          onComplete();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      setMessage("Video processing");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };
  return (
    <label>
      {asIntro ? "Intro video · max 2:00" : "Upload video"}
      <input
        type="file"
        accept="video/*"
        disabled={uploading || !lessonId}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      {message && <span role="status">{message}</span>}
    </label>
  );
}

function CreateCourse({ onCreate }: { onCreate: (id: string) => void }) {
  const [name, setName] = useState(""),
    [channel, setChannel] = useState("firearms-101"),
    [error, setError] = useState("");
  return (
    <form
      className="osPanel"
      onSubmit={(e) => {
        e.preventDefault();
        void api<Course>("", { action: "create", name, channel })
          .then((c) => onCreate(c.channel.id))
          .catch((e) => setError(e.message));
      }}
    >
      <label>
        Course title
        <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Channel
        <select value={channel} onChange={(e) => setChannel(e.target.value)}>
          {[
            ["firearms-101", "Firearms 101"],
            ["skills-and-training", "Skills and Training"],
            ["gunsmith", "Gunsmith"],
            ["sport-shooting", "Sport Shooting"],
            ["advanced-skills", "Advanced Skills"],
          ].map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button>Create course</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
function LessonFileUpload({
  courseId,
  lessonId,
  onComplete,
}: {
  courseId: string;
  lessonId: string;
  onComplete: () => void;
}) {
  const [message, setMessage] = useState("");
  return (
    <label>
      Upload file
      <input
        type="file"
        accept=".pdf,.txt,.zip"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const body = new FormData();
          body.set("file", file);
          body.set("lessonId", lessonId);
          void fetch(`/api/academy-studio/files?course=${encodeURIComponent(courseId)}`, {
            method: "POST",
            body,
          })
            .then(async (r) => {
              if (!r.ok) throw Error("Upload failed");
              setMessage("Saved");
              onComplete();
            })
            .catch((e) => setMessage(e.message));
        }}
      />
      {message && <span role="status">{message}</span>}
    </label>
  );
}
