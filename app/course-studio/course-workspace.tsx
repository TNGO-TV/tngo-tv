"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { studioCourse, studioAnalytics } from "../../lib/server/academy-d1-studio";
import "./course-workspace.css";
import { H5pReview } from "./h5p-review";
import { useSlideBuilder } from "./slide-builder";
import { useQuizBuilder } from "./quiz-builder";
import { useVideoBuilder } from "./video-builder";
import type { Hotspot } from "./video-model";
import { CourseVideo } from "../academy/course-video";
import { PageHead } from "../ui/page-head";
import type { EditorSession, StudioStudent } from "./studio-types";
import { LAYOUTS, LAYOUT_CHIPS, hasImage, textSlots } from "./slide-model";
import { QUESTION_TYPES, QUESTIONS, TYPE_CHIPS } from "./quiz-model";
type Course = Awaited<ReturnType<typeof studioCourse>>;
type Analytics = Awaited<ReturnType<typeof studioAnalytics>>;
type Student = StudioStudent;
// The Analytics period: the number of days back from today ("All time" starts in 2020).
/** Pass mark and attempts: 1 to 100. */
const PERCENTS = Array.from({ length: 100 }, (_, index) => index + 1);
const PERIODS: Array<[string, number]> = [
  ["Last 30 days", 30],
  ["Last 90 days", 90],
  ["Last 12 months", 365],
  ["All time", 0],
];
const periodStart = (days: number) =>
  days ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : "2020-01-01";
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
const LESSON_DRAG = "application/x-tngo-lesson";

const ADD_MENU: Array<[string, string]> = [
  ["Section", "section"],
  ["Video lesson", "video"],
  ["Slides", "slides"],
  ["Quiz", "quiz"],
  ["Document / PDF", "document"],
  ["Downloadable file", "download"],
];
const STUDIO_TABS = ["Outline", "Lesson editor", "Pricing", "Students", "Analytics"];
export default function CourseWorkspace({
  initialCourseId,
  initialLessonId = "",
  initialTab = "",
}: {
  initialCourseId: string;
  initialLessonId?: string;
  initialTab?: string;
}) {
  const [courses, setCourses] = useState<Array<{ id: string; name: string }>>([]);
  const [selected, setSelected] = useState(initialCourseId || "");
  const [course, setCourse] = useState<Course | null>(null);
  const [lessonId, setLessonId] = useState("");
  const [tab, setTab] = useState(
    STUDIO_TABS.includes(initialTab) ? initialTab : initialLessonId ? "Lesson editor" : "Outline",
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  const [title, setTitle] = useState("");
  const [sectionTitle, setSectionTitle] = useState("");
  const [price, setPrice] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [days, setDays] = useState(30);
  const from = useMemo(() => periodStart(days), [days]);
  const [session, setSession] = useState<EditorSession>(idle);
  const [adding, setAdding] = useState<string | null>(null);
  const [addName, setAddName] = useState("");
  const [channel, setChannel] = useState("firearms-101");
  const [addKind, setAddKind] = useState("slides");
  useEffect(() => {
    let active = true;
    void api<{ courses: Array<{ id: string; name: string }> }>("")
      .then((result) => {
        if (active) setCourses(result.courses);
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
          setSectionTitle(
            result.sections.find((section) => section.id === first?.sectionId)?.title ?? "",
          );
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
    const chosen = source?.lessons.find((item) => item.id === id);
    setLessonId(id);
    setTitle(chosen?.name ?? "");
    setSectionTitle(source?.sections.find((s) => s.id === chosen?.sectionId)?.title ?? "");
    setSession(idle);
    setVideoTime(0);
    setSeek(undefined);
  };
  // A lesson dropped on another takes its place (and its section); the intro stays first.
  const drop = async (from: string, to: string) => {
    if (!course || from === to) return;
    const target = course.lessons.find((item) => item.id === to);
    const moving = course.lessons.find((item) => item.id === from);
    if (!target || !moving || moving.tags.includes("intro")) return;
    setWorking(true);
    setError("");
    try {
      let current = course;
      if (target.sectionId && target.sectionId !== moving.sectionId)
        current = await api<Course>(`?course=${encodeURIComponent(selected)}`, {
          action: "assign-section",
          lessonId: from,
          sectionId: target.sectionId,
          version: current.version,
        });
      const ids = current.lessons.map((item) => item.id).filter((id) => id !== from);
      ids.splice(ids.indexOf(to), 0, from);
      setCourse(
        await api<Course>(`?course=${encodeURIComponent(selected)}`, {
          action: "reorder",
          ids,
          version: current.version,
        }),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Save failed");
      reload();
    } finally {
      setWorking(false);
    }
  };
  const leave = () => {
    setSelected("");
    setCourse(null);
    setLessonId("");
    setStudents([]);
    setAnalytics(null);
    setSession(idle);
    setTab("Outline");
  };
  const intro = course?.lessons.find((lesson) => lesson.tags.includes("intro"));
  const lesson = course?.lessons.find((item) => item.id === lessonId);
  const editable = Boolean(
    lesson &&
    ["slides", "quiz", "video"].includes(lesson.slide_category) &&
    (lesson.slide_category !== "video" || lesson.videoReady) &&
    !lesson.tags.includes("intro"),
  );
  const slideLesson = Boolean(editable && lesson?.slide_category === "slides");
  const quizLesson = Boolean(editable && lesson?.slide_category === "quiz");
  const videoLesson = Boolean(editable && lesson?.slide_category === "video");
  const reportBuilder = (next: Partial<EditorSession>) => {
    // A save or upload that fails for any other reason is reported on the page.
    if (next.state === "error" || next.upload === "failed") setError(next.message ?? "");
    if (next.state === "saved") setError("");
    setSession((value) => ({
      state: next.state ?? value.state,
      upload: next.upload ?? value.upload,
      message: next.message ?? value.message,
    }));
  };
  const open = (kind: boolean) =>
    kind && lesson && tab === "Lesson editor"
      ? { courseId: selected, lessonId: lesson.id, title: lesson.name }
      : null;
  const builder = useSlideBuilder(open(slideLesson), reportBuilder);
  const quiz = useQuizBuilder(open(quizLesson), reportBuilder);
  const video = useVideoBuilder(open(videoLesson), reportBuilder);
  // The playhead (seconds) and a requested seek, for the video builder.
  const [videoTime, setVideoTime] = useState(0);
  const [seek, setSeek] = useState<number | undefined>(undefined);
  const policy = course?.quizzes.find((item) => item.lessonId === lesson?.id)?.policy;
  // The question the Quiz builder panel edits: the quiz lesson's, or the video's selected one.
  const question = quizLesson ? quiz.current : (video.current?.question ?? null);
  const edits = quizLesson ? quiz : video;
  const slide = builder.current;
  const lessonReviews =
    course?.pendingH5pReviews.filter((review) => review.lessonId === lessonId) ?? [];
  const addDialog = adding && (
    <form
      className="tv-panel tv-form csDialog"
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
        <button type="button" className="tv-btn-ghost" onClick={() => setAdding(null)}>
          Cancel
        </button>
      </header>
      <label className="tv-field">
        <span>
          {adding === "course"
            ? "Course title"
            : adding === "section"
              ? "Section title"
              : "Lesson title"}
        </span>
        <input
          className="tv-input"
          autoFocus
          required
          maxLength={200}
          value={addName}
          onChange={(event) => setAddName(event.target.value)}
        />
      </label>
      {adding === "course" && (
        <label className="tv-field">
          <span>Channel</span>
          <select
            className="tv-select"
            value={channel}
            onChange={(event) => setChannel(event.target.value)}
          >
            {CHANNELS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {adding === "lesson-kind" && (
        <label className="tv-field">
          <span>Lesson type</span>
          <select
            className="tv-select"
            value={addKind}
            onChange={(event) => setAddKind(event.target.value)}
          >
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
      <button className="tv-btn-lime" disabled={working || !addName.trim()}>
        {adding === "course" ? "Create course" : "Add"}
      </button>
    </form>
  );

  const resetCourse = () => {
    setCourse(null);
    setStudents([]);
    setAnalytics(null);
    setSession(idle);
  };
  const startAdd = (kind: string) => {
    setAdding(kind);
    setAddName("");
  };
  const footer = (
    <>
      {addDialog}
      {(quizLesson || videoLesson) && !error && edits.incomplete.length ? (
        // Only complete questions are saved; the page says which are waiting.
        <p className="tv-status" role="status">
          {edits.incomplete.length === 1
            ? `Question ${edits.incomplete[0]} saves once it has its question, two answers and a correct answer.`
            : `Questions ${edits.incomplete.join(", ")} save once each has its question, two answers and a correct answer.`}
        </p>
      ) : null}
      {error && (
        <p className="tv-status" role="alert">
          {error}
          {session.state === "error" &&
            tab === "Lesson editor" &&
            (slideLesson || quizLesson || videoLesson) && (
              <button
                type="button"
                className="tv-btn-ghost"
                onClick={() => void (slideLesson ? builder : quizLesson ? quiz : video).retry()}
              >
                Retry save
              </button>
            )}
        </p>
      )}
      {notice && (
        <p className="tv-status" role="status">
          {notice}
        </p>
      )}
    </>
  );

  if (!course)
    return (
      <div className="tv-surface tv-surface-light csStudio">
        <PageHead
          eyebrow="TNGO Academy"
          title="Course Studio"
          lede="Choose a course to edit its outline, lessons, pricing and students, or start a new one."
          narrow
        />
        <main className="tv-container csHome">
          <section className="tv-panel" aria-labelledby="cs-courses">
            <h2 id="cs-courses">Courses and lessons</h2>
            <div className="tv-form">
              <label className="tv-field">
                <span>Course</span>
                <select
                  className="tv-select"
                  value={selected}
                  disabled={working}
                  onChange={(event) => {
                    setSelected(event.target.value);
                    resetCourse();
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
              </label>
              <div className="tv-actions">
                <button
                  type="button"
                  className="tv-btn-lime"
                  disabled={working}
                  onClick={() => startAdd("course")}
                >
                  Create course
                </button>
              </div>
            </div>
          </section>
          {selected && !error && <p className="tv-empty">Opening the course…</p>}
          {footer}
        </main>
      </div>
    );

  const usd = (minor: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);
  const share = (part: number, whole: number) =>
    whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "–";
  const previewHref = lesson
    ? `/academy/courses/${encodeURIComponent(course.channel.slug)}/preview/${encodeURIComponent(lesson.id)}`
    : null;
  const published = course.channel.is_published;
  const sessionMessage =
    session.message &&
    ["saved", "submitted", "conflict", "revoked", "closed"].includes(session.state)
      ? session.message
      : "";

  const lessonRow = (item: Course["lessons"][number]) => {
    const index = course.lessons.findIndex((entry) => entry.id === item.id);
    const fixed = item.tags.includes("intro");
    return (
      <li key={item.id}>
        <button
          type="button"
          className="csLesson"
          aria-pressed={item.id === lessonId}
          aria-keyshortcuts={fixed ? undefined : "Alt+ArrowUp Alt+ArrowDown"}
          draggable={!fixed && !working}
          onClick={() => choose(item.id)}
          onDragStart={(event) => {
            event.dataTransfer.setData(LESSON_DRAG, item.id);
            event.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes(LESSON_DRAG)) event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            void drop(event.dataTransfer.getData(LESSON_DRAG), item.id);
          }}
          onKeyDown={(event) => {
            if (fixed || working || !event.altKey) return;
            const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
            const next = course.lessons[index + step];
            if (!step || !next || next.tags.includes("intro")) return;
            event.preventDefault();
            move(item.id, index + step);
          }}
        >
          <span className="csLessonTitle">{item.name}</span>
          <span className="tv-mono csMeta">
            {fixed ? "Intro · " : ""}
            {lengthOf(item.slide_category, item.completion_time)}
            {item.is_preview ? " · Free" : ""}
          </span>
        </button>
      </li>
    );
  };
  const unsectioned = course.lessons.filter(
    (item) => !item.sectionId || !course.sections.some((s) => s.id === item.sectionId),
  );
  const toggle = (label: string, on: boolean, disabled: boolean, onClick: () => void) => (
    <button
      type="button"
      className="csToggle"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const outline = (
    <aside className="tv-panel csOutline" aria-labelledby="cs-outline">
      <h2 id="cs-outline">Course outline</h2>
      <div className="csFree">
        <IntroUpload
          courseId={selected}
          introId={intro?.id}
          addIntro={async (name: string) => {
            const result = await mutate({ action: "add", name, category: "video" });
            return result?.lessons.at(-1)?.id;
          }}
          onComplete={reload}
          onMessage={(message, failed) => {
            setNotice(failed ? "" : message);
            setError(failed ? message : "");
          }}
        />
        {toggle(
          "First lesson free",
          Boolean(course.channel.first_lesson_free),
          working,
          () => void mutate({ action: "first-free", free: !course.channel.first_lesson_free }),
        )}
        {toggle("Selected lesson free", Boolean(lesson?.is_preview), working || !lesson, () => {
          if (lesson)
            void mutate({ action: "preview", lessonId: lesson.id, free: !lesson.is_preview });
        })}
        {toggle(
          "Sign-in needed for free lessons",
          Boolean(course.channel.free_requires_signin),
          working,
          () => void mutate({ action: "signin", required: !course.channel.free_requires_signin }),
        )}
      </div>
      {course.lessons.length === 0 && course.sections.length === 0 ? (
        <p className="tv-empty">No lessons yet. Add a section or a lesson below.</p>
      ) : (
        <div className="csOutlineList">
          {unsectioned.length > 0 && <ol>{unsectioned.map(lessonRow)}</ol>}
          {course.sections.map((group) => (
            <section key={group.id} aria-labelledby={`cs-section-${group.id}`}>
              <h3 id={`cs-section-${group.id}`}>{group.title}</h3>
              <ol>{course.lessons.filter((item) => item.sectionId === group.id).map(lessonRow)}</ol>
            </section>
          ))}
        </div>
      )}
      <div className="csAdd" role="group" aria-label="Add to the course">
        {ADD_MENU.map(([label, kind]) => (
          <button
            key={kind}
            type="button"
            className="tv-btn-ghost"
            disabled={working}
            aria-label={`Add ${label}`}
            onClick={() => startAdd(kind)}
          >
            + {label}
          </button>
        ))}
      </div>
    </aside>
  );

  const questionEditor = () =>
    question?.type ? (
      <div className="csQuestion">
        <div className="csChips" role="group" aria-label="Question type">
          {QUESTION_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              className="tv-chip"
              aria-pressed={question.type === type}
              onClick={() => edits.type(type)}
            >
              {TYPE_CHIPS[type]}
            </button>
          ))}
        </div>
        <label className="tv-field">
          <span>Question</span>
          <textarea
            className="tv-input"
            maxLength={2000}
            value={question.text}
            onChange={(event) => edits.text(event.target.value)}
          />
        </label>
        <ol className="csAnswers">
          {question.answers.map((answer, index) => (
            <li key={index}>
              <button
                type="button"
                className="csCorrect"
                aria-pressed={answer.correct}
                aria-label={`Answer ${index + 1} is correct`}
                onClick={() => edits.correct(index)}
              >
                {answer.correct ? "Correct" : "Mark correct"}
              </button>
              <input
                className="tv-input"
                aria-label={`Answer ${index + 1}`}
                placeholder="Answer"
                maxLength={2000}
                // True / false answers are the words True and False.
                readOnly={question.type === "truefalse"}
                value={answer.text}
                onChange={(event) => edits.answer(index, event.target.value)}
              />
            </li>
          ))}
        </ol>
      </div>
    ) : question ? (
      <p className="tv-empty">This question was made outside Course Studio and is kept as saved.</p>
    ) : null;

  const quizPanel = quizLesson && (
    <section className="tv-panel csBuilder" aria-label="Quiz builder">
      {!quiz.ready ? (
        <p className="tv-empty">Loading the quiz…</p>
      ) : (
        <>
          <div className="csRow">
            <label className="tv-field">
              <span>Pass mark</span>
              <select
                className="tv-select"
                value={quiz.passMark ?? policy?.passMark ?? 70}
                onChange={(event) => quiz.setPassMark(Number(event.target.value))}
              >
                {PERCENTS.map((value) => (
                  <option key={value} value={value}>
                    {value}%
                  </option>
                ))}
              </select>
            </label>
            <label className="tv-field">
              <span>Attempts</span>
              <select
                className="tv-select"
                value={policy?.maxAttempts ?? 3}
                onChange={(event) =>
                  lesson &&
                  void mutate({
                    action: "attempts",
                    lessonId: lesson.id,
                    attempts: Number(event.target.value),
                  })
                }
              >
                {PERCENTS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="csChips" role="group" aria-label="Questions">
            {quiz.questions.map((item, index) => (
              <button
                key={item.key}
                type="button"
                className="tv-chip"
                aria-pressed={item.key === question?.key}
                aria-label={`Question ${index + 1}`}
                onClick={() => quiz.select(item.key)}
              >
                {index + 1}
              </button>
            ))}
            <button
              type="button"
              className="tv-btn-ghost"
              disabled={quiz.questions.length >= QUESTIONS}
              onClick={quiz.add}
            >
              Add question
            </button>
          </div>
          {quiz.questions.length === 0 ? (
            <p className="tv-empty">No questions yet. Add the first one.</p>
          ) : (
            questionEditor()
          )}
        </>
      )}
    </section>
  );

  const slidePanel = slideLesson && (
    <section className="tv-panel csBuilder" aria-label="Slide builder">
      {!builder.ready ? (
        <p className="tv-empty">Loading the slides…</p>
      ) : (
        <>
          <div className="csChips" role="group" aria-label="Slides">
            {builder.slides.map((item, index) => (
              <button
                key={item.key}
                type="button"
                className="tv-chip"
                aria-pressed={item.key === slide?.key}
                aria-label={`Slide ${index + 1}`}
                onClick={() => builder.select(item.key)}
              >
                {index + 1}
              </button>
            ))}
            <button type="button" className="tv-btn-ghost" onClick={builder.add}>
              Add slide
            </button>
          </div>
          {builder.slides.length === 0 ? (
            <p className="tv-empty">No slides yet. Add the first one.</p>
          ) : !slide?.layout ? (
            <p className="tv-empty">
              This slide was made outside Course Studio and is kept as saved.
            </p>
          ) : (
            <>
              <div className="csChips" role="group" aria-label="Layout">
                {LAYOUTS.map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    className="tv-chip"
                    aria-pressed={slide.layout === layout}
                    onClick={() => builder.layout(layout)}
                  >
                    {LAYOUT_CHIPS[layout]}
                  </button>
                ))}
              </div>
              <div className="csSlide">
                {textSlots(slide.layout).map((label) => (
                  <label className="tv-field" key={label}>
                    <span>{label}</span>
                    {label === "Slide title" ? (
                      <input
                        className="tv-input"
                        maxLength={5000}
                        value={slide.text[label] ?? ""}
                        onChange={(event) => builder.text(label, event.target.value)}
                      />
                    ) : (
                      <textarea
                        className="tv-input"
                        maxLength={5000}
                        value={slide.text[label] ?? ""}
                        onChange={(event) => builder.text(label, event.target.value)}
                      />
                    )}
                  </label>
                ))}
                {hasImage(slide.layout) && (
                  <div className="csSlideImage">
                    {slide.image ? (
                      <img src={builder.imageUrl(slide.image.file.path)} alt={slide.image.alt} />
                    ) : (
                      <div className="tv-neutral-box csBlank" />
                    )}
                    <label className="tv-btn-ghost csFile" aria-busy={session.upload === "started"}>
                      {slide.image ? "Replace image" : "Add image"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={session.upload === "started"}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void builder.image(file);
                        }}
                      />
                    </label>
                    <label className="tv-field">
                      <span>Alternative text</span>
                      <input
                        className="tv-input"
                        maxLength={500}
                        disabled={!slide.image}
                        value={slide.image?.alt ?? ""}
                        onChange={(event) => builder.alt(event.target.value)}
                      />
                    </label>
                    {session.upload === "started" && (
                      <p className="tv-status" role="status">
                        Uploading image
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );

  const duration = Math.round((lesson?.completion_time ?? 0) * 3600);
  const inspector = video.hotspot ?? video.chapter;
  const momentField = (label: string, end: boolean) =>
    inspector && (
      <label className="tv-field" key={inspector.key + label}>
        <span>{label} (minutes:seconds)</span>
        <input
          className="tv-input"
          defaultValue={formatMoment(end ? video.hotspot!.end : inspector.time)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const field = e.currentTarget;
            const match = /^(?:(\d+):([0-5]\d(?:\.\d+)?)|(\d+(?:\.\d+)?))$/.exec(
              field.value.trim(),
            );
            const t = match
              ? match[3] === undefined
                ? Number(match[1]) * 60 + Number(match[2])
                : Number(match[3])
              : NaN;
            const max = end || !video.hotspot ? duration : video.hotspot.end;
            if (!Number.isFinite(t) || t < (end ? inspector.time : 0) || t > max) {
              field.value = formatMoment(end ? video.hotspot!.end : inspector.time);
              setError("Choose a time within the selected interval.");
              return;
            }
            field.value = formatMoment(t);
            if (video.hotspot) video.updateHotspot(end ? { end: t } : { time: t });
            else video.updateChapter({ time: t });
          }}
        />
      </label>
    );
  const lane = (
    label: string,
    items: Array<{ key: string; time: number; label: string; selected: boolean; pick(): void }>,
  ) => (
    <div className="csLane">
      <h4>{label}</h4>
      {items.length === 0 ? (
        <p className="tv-empty">None yet.</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className="tv-chip"
                aria-pressed={item.selected}
                onClick={item.pick}
              >
                <span className="tv-mono csMeta">{formatMoment(item.time)}</span> {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  const videoPanel = lesson?.slide_category === "video" && !lesson.tags.includes("intro") && (
    <section className="tv-panel csBuilder" aria-label="Interactive video builder">
      <div className="csVideo">
        {lesson.videoReady ? (
          <>
            <CourseVideo
              key={lesson.id}
              title={lesson.name}
              manifestUrl={`/api/academy/h5p-video/${encodeURIComponent(lesson.id)}`}
              onTimeChange={(time) => {
                setVideoTime(time);
                // Once the player moves, the same marker can request another seek.
                setSeek(undefined);
              }}
              seekTo={seek}
            />
            {video.hotspots
              .filter((h) => videoTime >= h.time && videoTime <= h.end)
              .map((h) => (
                <HotspotMarker
                  key={h.key}
                  hotspot={h}
                  selected={video.selected === h.key}
                  select={() => video.select(h.key)}
                  update={(fields) => video.updateHotspot(fields, h.key)}
                />
              ))}
          </>
        ) : (
          <div className="tv-neutral-box csBlank" />
        )}
      </div>
      <div className="tv-actions">
        <LessonVideoUpload
          key={lesson.id}
          courseId={selected}
          lessonId={lesson.id}
          onComplete={reload}
          ready={Boolean(lesson.videoReady)}
          onMessage={setNotice}
        />
        {lesson.videoReady && (
          <button
            type="button"
            className="tv-btn-ghost"
            disabled={working}
            onClick={() => void mutate({ action: "intro", lessonId: lesson.id })}
          >
            Use as intro
          </button>
        )}
      </div>
      {videoLesson && (
        <>
          <div className="csRow" role="group" aria-label="Add at the playhead">
            <span className="tv-mono csMeta">Playhead {formatMoment(videoTime)}</span>
            <button
              type="button"
              className="tv-btn-ghost"
              disabled={!video.ready}
              onClick={() => video.add(Math.round(videoTime * 10) / 10)}
            >
              Add question
            </button>
            <button
              type="button"
              className="tv-btn-ghost"
              disabled={!video.ready}
              onClick={() => video.addHotspot(videoTime, Math.max(videoTime, duration))}
            >
              Add hotspot
            </button>
            <button
              type="button"
              className="tv-btn-ghost"
              disabled={!video.ready}
              onClick={() => video.addChapter(videoTime)}
            >
              Add chapter
            </button>
          </div>
          <div className="csLanes">
            {lane(
              "Questions",
              video.questions.map((item, index) => ({
                key: item.key,
                time: item.time,
                label: `Question ${index + 1}`,
                selected: item.key === video.current?.key,
                pick: () => {
                  video.select(item.key);
                  setSeek(item.time);
                },
              })),
            )}
            {lane(
              "Hotspots",
              video.hotspots.map((item) => ({
                key: item.key,
                time: item.time,
                label: item.label || "Hotspot",
                selected: video.selected === item.key,
                pick: () => {
                  video.select(item.key);
                  setSeek(item.time);
                },
              })),
            )}
            {lane(
              "Chapters",
              video.chapters.map((item) => ({
                key: item.key,
                time: item.time,
                label: item.label || "Chapter",
                selected: video.selected === item.key,
                pick: () => {
                  video.select(item.key);
                  setSeek(item.time);
                },
              })),
            )}
          </div>
          {inspector && (
            <div className="tv-form csInspector" aria-label={video.hotspot ? "Hotspot" : "Chapter"}>
              <h3>{video.hotspot ? "Hotspot" : "Chapter"}</h3>
              <label className="tv-field">
                <span>Label</span>
                <input
                  className="tv-input"
                  value={inspector.label}
                  maxLength={200}
                  onChange={(e) =>
                    video.hotspot
                      ? video.updateHotspot({ label: e.target.value })
                      : video.updateChapter({ label: e.target.value })
                  }
                />
              </label>
              {momentField("Appears", false)}
              {video.hotspot && momentField("Disappears", true)}
              {video.hotspot && (
                <>
                  <label className="tv-field">
                    <span>Detail card</span>
                    <textarea
                      className="tv-input"
                      value={video.hotspot.detail}
                      maxLength={2000}
                      onChange={(e) => video.updateHotspot({ detail: e.target.value })}
                    />
                  </label>
                  {toggle("Pause video on click", video.hotspot.pause, false, () =>
                    video.updateHotspot({ pause: !video.hotspot?.pause }),
                  )}
                </>
              )}
            </div>
          )}
          {video.current && questionEditor()}
        </>
      )}
    </section>
  );

  const editorPanel = !lesson ? (
    <p className="tv-empty">Add a lesson to start editing.</p>
  ) : (
    <>
      <section className="tv-panel" aria-labelledby="cs-lesson">
        <p className="tv-eyebrow">{KINDS[lesson.slide_category] ?? "Lesson"}</p>
        <h2 id="cs-lesson">{lesson.name}</h2>
        {["document", "download"].includes(lesson.slide_category) && (
          <LessonFileUpload
            key={lesson.id}
            courseId={selected}
            lessonId={lesson.id}
            onComplete={reload}
          />
        )}
        {lesson.tags.includes("intro") && (
          <p className="tv-empty">This is the course intro. Replace it from the outline.</p>
        )}
      </section>
      {slidePanel}
      {quizPanel}
      {videoPanel}
      {lessonReviews.map((review) => (
        <H5pReview key={review.id} draftId={review.id} lessonTitle={review.title} />
      ))}
    </>
  );

  const outlinePanel = (
    <section className="tv-panel tv-form" aria-labelledby="cs-titles">
      <h2 id="cs-titles">Titles</h2>
      <label className="tv-field">
        <span>Section title</span>
        <input
          className="tv-input"
          maxLength={200}
          disabled={!lesson?.sectionId || working}
          value={sectionTitle}
          onChange={(event) => setSectionTitle(event.target.value)}
          onBlur={() => {
            const current = course.sections.find((s) => s.id === lesson?.sectionId);
            if (current && sectionTitle.trim() && sectionTitle !== current.title)
              void mutate({ action: "rename-section", sectionId: current.id, name: sectionTitle });
          }}
        />
      </label>
      <label className="tv-field">
        <span>Lesson title</span>
        <input
          className="tv-input"
          maxLength={200}
          disabled={!lesson || working}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            if (lesson && title.trim() && title !== lesson.name)
              void mutate({ action: "rename", lessonId: lesson.id, name: title });
          }}
        />
      </label>
    </section>
  );

  const pricingPanel = (
    <section className="tv-panel tv-form" aria-labelledby="cs-pricing">
      <h2 id="cs-pricing">Pricing</h2>
      <label className="tv-field">
        <span>Price · USD</span>
        <input
          className="tv-input"
          type="number"
          min={0}
          step="0.01"
          disabled={working}
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
      </label>
      <div className="tv-actions">
        <button
          type="button"
          className="tv-btn-lime"
          disabled={working}
          onClick={() => void mutate({ action: "pricing", price: Number(price) })}
        >
          Save price
        </button>
      </div>
    </section>
  );

  const studentsPanel = (
    <section className="tv-panel" aria-labelledby="cs-students">
      <h2 id="cs-students">Students</h2>
      {students.length === 0 ? (
        <p className="tv-empty">No students have enrolled yet.</p>
      ) : (
        <ul className="csStudents">
          {students.map((learner) => {
            const name = learner.name ?? "Name not set";
            const percent = Math.max(0, Math.min(100, Math.round(learner.completion)));
            return (
              <li key={learner.id}>
                <span className="csLessonTitle">{name}</span>
                <meter
                  className="tv-meter"
                  min={0}
                  max={100}
                  value={percent}
                  aria-label={`${name} progress`}
                />
                <span className="tv-mono csMeta">
                  {percent}% · {learner.lessonsComplete} of {learner.lessonsTotal} lessons complete
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  const lessonTable = (
    caption: string,
    rows: NonNullable<Analytics>["lessons"],
    heading: string,
    rate: (row: NonNullable<Analytics>["lessons"][number]) => string,
  ) => (
    <section className="tv-panel">
      <h3>{caption}</h3>
      {rows.length === 0 ? (
        <p className="tv-empty">No lesson activity in this period.</p>
      ) : (
        <table className="csTable">
          <thead>
            <tr>
              <th scope="col">Lesson</th>
              <th scope="col">{heading}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.title}</td>
                <td className="tv-mono csMeta">{rate(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
  const analyticsPanel = (
    <div className="csAnalytics">
      <section className="tv-panel" aria-labelledby="cs-analytics">
        <div className="csRow">
          <h2 id="cs-analytics">Analytics</h2>
          <label className="tv-field">
            <span>Period</span>
            <select
              className="tv-select"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              {PERIODS.map(([label, value]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!analytics ? (
          <p className="tv-empty">Loading the figures…</p>
        ) : (
          <dl className="csFigures">
            {(
              [
                ["Revenue", usd(analytics.revenue)],
                ["Refunds", usd(analytics.refunds)],
                ["Enrolments", String(analytics.enrolments)],
                ["Active students", String(analytics.activeStudents)],
                [
                  "Average rating",
                  analytics.averageRating === null ? "–" : analytics.averageRating.toFixed(1),
                ],
                ["Intro views", String(analytics.introViews)],
                ["Free lesson views", String(analytics.freeLessonViews)],
                ["Purchases", String(analytics.purchases)],
                ["Intro to free lesson", share(analytics.freeLessonViews, analytics.introViews)],
                ["Free lesson to purchase", share(analytics.purchases, analytics.freeLessonViews)],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      {analytics &&
        lessonTable("Drop-off by lesson", analytics.lessons, "Drop-off", (row) =>
          share(Math.max(0, row.viewed - row.completed), row.viewed),
        )}
      {analytics &&
        lessonTable(
          "Quiz pass rate",
          analytics.lessons.filter((row) => row.passRate !== null),
          "Pass rate",
          (row) => `${Math.round(row.passRate ?? 0)}%`,
        )}
    </div>
  );

  return (
    <div className="tv-surface tv-surface-light csStudio">
      <section className="tv-section csHead">
        <div className="tv-container">
          <button type="button" className="tv-btn-ghost csBack" onClick={leave}>
            All courses
          </button>
          <p className="tv-eyebrow">Course Studio</p>
          <div className="csTitleRow">
            <h1 className="tv-h1">{course.channel.name}</h1>
            <span className="tv-chip">{published ? "Published" : "Draft"}</span>
          </div>
          <div className="tv-actions">
            {previewHref ? (
              <a className="tv-btn-ghost" href={previewHref}>
                Preview as learner
              </a>
            ) : null}
            <button
              type="button"
              className="tv-btn-lime"
              disabled={
                working ||
                session.state === "revoked" ||
                (!published && ["conflict", "closed", "error"].includes(session.state))
              }
              onClick={() => void mutate({ action: published ? "unpublish" : "publish" })}
            >
              {published ? "Unpublish course" : "Publish course"}
            </button>
          </div>
          <nav className="csTabs" aria-label="Course Studio">
            {STUDIO_TABS.map((name) => (
              <button
                key={name}
                type="button"
                className="tv-chip"
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </nav>
        </div>
      </section>
      <div className="tv-container csBody">
        {outline}
        <main className="csMain">
          {sessionMessage && (
            <p className="tv-status" role="status">
              {sessionMessage}
            </p>
          )}
          {tab === "Outline"
            ? outlinePanel
            : tab === "Pricing"
              ? pricingPanel
              : tab === "Students"
                ? studentsPanel
                : tab === "Analytics"
                  ? analyticsPanel
                  : editorPanel}
          {footer}
        </main>
      </div>
    </div>
  );
}

/** Uploads a video to a lesson and waits until it is ready to play; as the intro, it must be
 * two minutes or less. */
async function uploadVideo(courseId: string, lessonId: string, file: File, asIntro: boolean) {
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
  if (!(duration > 0)) throw new Error("Video unavailable");
  if (asIntro && duration > 120) throw new Error("Intro must be two minutes or less");
  const course = encodeURIComponent(courseId);
  const created = await api<{ id: string; url: string }>(`/upload?course=${course}`, {
    lessonId,
    asIntro,
  });
  const sent = await fetch(created.url, { method: "PUT", body: file });
  if (!sent.ok) throw new Error("Upload failed");
  for (let attempt = 0; attempt < 60; attempt++) {
    const result = await api<{ ready: boolean }>(`/upload?course=${course}`, {
      lessonId,
      uploadId: created.id,
      asIntro,
    });
    if (result.ready) return true;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return false;
}

/** The outline's intro video picker. */
function IntroUpload({
  courseId,
  introId,
  addIntro,
  onComplete,
  onMessage,
}: {
  courseId: string;
  introId?: string;
  addIntro(name: string): Promise<string | undefined>;
  onComplete: () => void;
  onMessage(message: string, failed?: boolean): void;
}) {
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    setUploading(true);
    onMessage("Uploading intro");
    try {
      const lessonId =
        introId ?? (await addIntro(file.name.replace(/\.[^.]+$/, "").slice(0, 200) || "Intro"));
      if (!lessonId) throw new Error("Upload failed");
      const ready = await uploadVideo(courseId, lessonId, file, true);
      onMessage(ready ? "" : "Video processing");
      onComplete();
    } catch (reason) {
      onMessage(reason instanceof Error ? reason.message : "Upload failed", true);
    } finally {
      setUploading(false);
    }
  };
  return (
    <label className="tv-btn-ghost csFile" aria-busy={uploading}>
      {introId ? "Replace intro video" : "Upload intro video"}
      <span className="csHint">16:9, two minutes or less</span>
      <input
        type="file"
        accept="video/*"
        aria-label="Upload intro video, 16:9, two minutes or less"
        disabled={uploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
    </label>
  );
}

/** The lesson's own video picker (Mux). */
function LessonVideoUpload({
  courseId,
  lessonId,
  onComplete,
  ready,
  onMessage,
}: {
  courseId: string;
  lessonId: string;
  onComplete(): void;
  ready: boolean;
  onMessage(message: string): void;
}) {
  const [uploading, setUploading] = useState(false);
  return (
    <label className="tv-btn-ghost csFile" aria-busy={uploading}>
      {ready ? "Replace video" : "Upload video"}
      <input
        type="file"
        accept="video/*"
        aria-label={ready ? "Replace video" : "Upload video"}
        disabled={uploading}
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setUploading(true);
          onMessage("Uploading video");
          try {
            const done = await uploadVideo(courseId, lessonId, file, false);
            onMessage(done ? "Video uploaded" : "Video processing");
            onComplete();
          } catch (reason) {
            onMessage(reason instanceof Error ? reason.message : "Upload failed");
          } finally {
            setUploading(false);
          }
        }}
      />
    </label>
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
    <>
      <label className="tv-btn-ghost csFile">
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
      </label>
      {message && (
        <p className="tv-status" role="status">
          {message}
        </p>
      )}
    </>
  );
}

function formatMoment(seconds: number) {
  const tenths = Math.round(seconds * 10);
  return (
    String(Math.floor(tenths / 600)).padStart(2, "0") +
    ":" +
    String(Math.floor(tenths / 10) % 60).padStart(2, "0") +
    (tenths % 10 ? "." + (tenths % 10) : "")
  );
}

/** Position and size are stored in H5P's percentage coordinates. */
function HotspotMarker({
  hotspot: h,
  selected,
  select,
  update,
}: {
  hotspot: Hotspot;
  selected: boolean;
  select(): void;
  update(fields: Partial<Hotspot>): void;
}) {
  const gesture = useRef<{
    clientX: number;
    clientY: number;
    initial: Hotspot;
    resize: boolean;
  } | null>(null);
  const clamp = (n: number, max: number, min = 0) => Math.min(max, Math.max(min, n));
  return (
    <button
      type="button"
      className="csHotspot"
      aria-label={h.label || "Hotspot"}
      aria-pressed={selected}
      title="Drag to move. Shift-drag to resize. Arrow keys also move or resize."
      style={{ left: h.x + "%", top: h.y + "%", width: h.width + "%", height: h.height + "%" }}
      onClick={select}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        select();
        gesture.current = {
          clientX: e.clientX,
          clientY: e.clientY,
          initial: h,
          resize:
            e.shiftKey || (e.target instanceof Element && !!e.target.closest("[data-resize]")),
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onLostPointerCapture={() => {
        gesture.current = null;
      }}
      onPointerMove={(e) => {
        const start = gesture.current;
        if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const box = e.currentTarget.parentElement?.getBoundingClientRect();
        if (!box?.width || !box.height) return;
        const dx = ((e.clientX - start.clientX) * 100) / box.width,
          dy = ((e.clientY - start.clientY) * 100) / box.height;
        const base = start.initial;
        update(
          start.resize
            ? {
                width: clamp(base.width + dx, 100 - base.x, 2),
                height: clamp(base.height + dy, 100 - base.y, 2),
              }
            : { x: clamp(base.x + dx, 100 - base.width), y: clamp(base.y + dy, 100 - base.height) },
        );
      }}
      onKeyDown={(e) => {
        const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0,
          dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        if (!dx && !dy) return;
        e.preventDefault();
        select();
        update(
          e.shiftKey
            ? {
                width: clamp(h.width + dx, 100 - h.x, 2),
                height: clamp(h.height + dy, 100 - h.y, 2),
              }
            : { x: clamp(h.x + dx, 100 - h.width), y: clamp(h.y + dy, 100 - h.height) },
        );
      }}
    >
      {selected && (
        <span data-resize className="csHotspotLabel">
          {h.label || "Hotspot"} · drag to place, resize
        </span>
      )}
    </button>
  );
}
