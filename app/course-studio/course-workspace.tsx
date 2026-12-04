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
  type StudioStudent,
} from "./studio-frames";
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
// Each tabbed frame loads when the Studio first enters that state.
const frames: Record<StudioState, () => Promise<{ default: unknown }>> = {
  outline: () => import("../figma-layouts/data/course-studio--studio-outline.json"),
  pricing: () => import("../figma-layouts/data/course-studio--studio-pricing.json"),
  students: () => import("../figma-layouts/data/course-studio--studio-students.json"),
  analytics: () => import("../figma-layouts/data/course-studio--studio-analytics.json"),
  slides: () => import("../figma-layouts/data/course-studio--studio-slides.json"),
  slidesTitle: () => import("../figma-layouts/data/course-studio--studio-slidesTitle.json"),
  slidesImageText: () => import("../figma-layouts/data/course-studio--studio-slidesImageText.json"),
  slidesSteps: () => import("../figma-layouts/data/course-studio--studio-slidesSteps.json"),
  slidesCompare: () => import("../figma-layouts/data/course-studio--studio-slidesCompare.json"),
  quiz: () => import("../figma-layouts/data/course-studio--studio-quiz.json"),
  quizMultiple: () => import("../figma-layouts/data/course-studio--studio-quizMultiple.json"),
  quizTrueFalse: () => import("../figma-layouts/data/course-studio--studio-quizTrueFalse.json"),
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
const LESSON_DRAG = "application/x-tngo-lesson";

const STUDIO_TABS = ["Outline", "Lesson editor", "Pricing", "Students", "Analytics"];
export default function CourseWorkspace({
  initialCourseId,
  initialLessonId = "",
  initialTab = "",
  homeFrames,
}: {
  initialCourseId: string;
  initialLessonId?: string;
  initialTab?: string;
  homeFrames: RouteLayouts;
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
  const [imageOpen, setImageOpen] = useState(false);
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
    setImageOpen(false);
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
  const editing = Boolean(course);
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
  const state = studioState(
    lesson?.slide_category,
    session,
    tab,
    slideLesson ? { layout: slide?.layout ?? null, imageOpen } : null,
    quizLesson ? (question?.type ?? null) : null,
  );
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
  const lessonReviews =
    course?.pendingH5pReviews.filter((review) => review.lessonId === lessonId) ?? [];
  const live = tab === "Lesson editor" && lesson && (
    <div className="figmaStudioLive">
      {["document", "download"].includes(lesson.slide_category) && (
        <LessonFileUpload
          key={lesson.id}
          courseId={selected}
          lessonId={lesson.id}
          onComplete={reload}
        />
      )}
      {videoLesson && (
        <button
          type="button"
          disabled={working}
          onClick={() => void mutate({ action: "intro", lessonId: lesson.id })}
        >
          Use as intro
        </button>
      )}
      {lessonReviews.map((review) => (
        <H5pReview key={review.id} draftId={review.id} lessonTitle={review.title} />
      ))}
    </div>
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
        { working },
        {
          create: () => {
            setAdding("course");
            setAddName("");
          },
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
        },
      ),
    [homeFrames, courses, selected, working],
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
              students: tab === "Students" ? students : null,
              analytics: tab === "Analytics" ? analytics : null,
              slides:
                slideLesson && builder.ready
                  ? {
                      slides: builder.slides.map((item) => ({
                        key: item.key,
                        selected: item.key === slide?.key,
                      })),
                      layout: slide?.layout ?? null,
                      image:
                        slide?.layout && slide.image
                          ? {
                              src: builder.imageUrl(slide.image.file.path),
                              alt: slide.image.alt,
                            }
                          : null,
                      imageOpen,
                    }
                  : null,
              video:
                lesson?.slide_category === "video"
                  ? {
                      video: Boolean(lesson.videoReady),
                      canAddQuestion: videoLesson && video.ready,
                      hotspots: video.hotspots,
                      chapters: video.chapters,
                      selectedItem: video.selected,
                      selectionKind: video.hotspot
                        ? "Hotspot"
                        : video.chapter
                          ? "Chapter"
                          : undefined,
                      duration: Math.round((lesson.completion_time ?? 0) * 3600),
                      time: videoTime,
                      questions: video.questions.map((item) => ({
                        key: item.key,
                        time: item.time,
                        selected: item.key === video.current?.key,
                      })),
                      quiz: {
                        canAdd: videoLesson && video.ready,
                        questions: [],
                        current: question
                          ? { type: question.type, answers: question.type ? question.answers : [] }
                          : null,
                        passMark: null,
                        attempts: null,
                      },
                    }
                  : null,
              quiz:
                quizLesson && quiz.ready
                  ? {
                      questions: quiz.questions.map((item) => ({
                        key: item.key,
                        selected: item.key === question?.key,
                      })),
                      current: question
                        ? {
                            type: question.type,
                            answers: question.type ? question.answers : [],
                          }
                        : null,
                      passMark: quiz.passMark ?? policy?.passMark ?? 70,
                      attempts: policy?.maxAttempts ?? 3,
                    }
                  : null,
            },
            {
              home: leave,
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
              dismissUpload: () => {
                setSession((value) => ({ ...value, upload: "none" }));
                setImageOpen(false);
              },
              savePrice: () => void mutate({ action: "pricing", price: Number(price) }),
              slide: builder.select,
              addSlide: builder.add,
              layout: builder.layout,
              question: quiz.select,
              addQuestion: videoLesson
                ? () => video.add(Math.round(videoTime * 10) / 10)
                : quiz.add,
              questionType: edits.type,
              markCorrect: edits.correct,
              addHotspot: () =>
                video.addHotspot(
                  videoTime,
                  Math.max(videoTime, (lesson?.completion_time ?? 0) * 3600),
                ),
              addChapter: () => video.addChapter(videoTime),
              selectVideoItem: (key, time) => {
                video.select(key);
                setSeek(time);
              },
              addVideoQuestion: () => video.add(Math.round(videoTime * 10) / 10),
              videoQuestion: (key: string) => {
                video.select(key);
                const at = video.questions.find((item) => item.key === key)?.time;
                if (at !== undefined) setSeek(at);
              },
              openImage: () => setImageOpen(true),
            },
            {
              intro: (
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
              ),
              row: (item: { id: string; title: string; selected: boolean }) => {
                const index = course.lessons.findIndex((entry) => entry.id === item.id);
                const fixed = Boolean(course.lessons[index]?.tags.includes("intro"));
                return (
                  <button
                    type="button"
                    className="figmaStudioRowControl"
                    aria-label={item.title}
                    aria-pressed={item.selected}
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
                  />
                );
              },
              sectionTitle: (
                <input
                  className="figmaStudioInput"
                  aria-label="Section title"
                  maxLength={200}
                  disabled={!lesson?.sectionId || working}
                  value={sectionTitle}
                  onChange={(event) => setSectionTitle(event.target.value)}
                  onBlur={() => {
                    const current = course.sections.find((s) => s.id === lesson?.sectionId);
                    if (current && sectionTitle.trim() && sectionTitle !== current.title)
                      void mutate({
                        action: "rename-section",
                        sectionId: current.id,
                        name: sectionTitle,
                      });
                  }}
                />
              ),
              lessonTitle: (
                <input
                  className="figmaStudioInput"
                  aria-label="Lesson title"
                  maxLength={200}
                  disabled={!lesson || working}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  onBlur={() => {
                    if (lesson && title.trim() && title !== lesson.name)
                      void mutate({ action: "rename", lessonId: lesson.id, name: title });
                  }}
                />
              ),
              period: (
                <select
                  className="figmaStudioSelectControl"
                  aria-label="Period"
                  value={days}
                  onChange={(event) => setDays(Number(event.target.value))}
                >
                  {PERIODS.map(([label, value]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              ),
              price: (
                <input
                  className="figmaStudioInput"
                  aria-label="Price · USD"
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={working}
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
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
              slideText: (label, type) => {
                const value = slide?.layout ? (slide.text[label] ?? "") : "";
                const field = {
                  className: "figmaStudioSlideText",
                  "aria-label": label,
                  placeholder: label,
                  maxLength: 5000,
                  style: type,
                  value,
                };
                return label === "Slide title" ? (
                  <input {...field} onChange={(event) => builder.text(label, event.target.value)} />
                ) : (
                  <textarea
                    {...field}
                    onChange={(event) => builder.text(label, event.target.value)}
                  />
                );
              },
              imagePicker: (
                <label
                  className="figmaStudioFileControl"
                  aria-busy={session.upload === "started" || undefined}
                >
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="Add image"
                    disabled={session.upload === "started"}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void builder.image(file);
                    }}
                  />
                </label>
              ),
              imageAlt: (type) => (
                <input
                  className="figmaStudioSlideText"
                  aria-label="Alternative text"
                  placeholder="Alternative text"
                  maxLength={500}
                  style={type}
                  disabled={!slide?.layout || !slide.image}
                  value={slide?.layout ? (slide.image?.alt ?? "") : ""}
                  onChange={(event) => builder.alt(event.target.value)}
                />
              ),
              inspectorField: (label) => {
                const item = video.hotspot ?? video.chapter;
                if (!item) return null;
                if (label === "Label")
                  return (
                    <input
                      className="figmaStudioInput"
                      aria-label={label}
                      value={item.label}
                      maxLength={200}
                      onChange={(e) =>
                        video.hotspot
                          ? video.updateHotspot({ label: e.target.value })
                          : video.updateChapter({ label: e.target.value })
                      }
                    />
                  );
                if (label === "Appears" || (label === "Disappears" && video.hotspot)) {
                  const end = label === "Disappears";
                  return (
                    <input
                      key={item.key + label}
                      className="figmaStudioInput"
                      aria-label={label + " (minutes:seconds)"}
                      defaultValue={formatMoment(end ? video.hotspot!.end : item.time)}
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
                        const max =
                          end || !video.hotspot
                            ? (lesson?.completion_time ?? 0) * 3600
                            : video.hotspot.end;
                        if (!Number.isFinite(t) || t < (end ? item.time : 0) || t > max) {
                          field.value = formatMoment(end ? video.hotspot!.end : item.time);
                          setError("Choose a time within the selected interval.");
                          return;
                        }
                        field.value = formatMoment(t);
                        if (video.hotspot) video.updateHotspot(end ? { end: t } : { time: t });
                        else video.updateChapter({ time: t });
                      }}
                    />
                  );
                }
                if (label === "Detail card" && video.hotspot)
                  return (
                    <textarea
                      className="figmaStudioInput"
                      aria-label="Detail card"
                      value={video.hotspot.detail}
                      maxLength={2000}
                      onChange={(e) => video.updateHotspot({ detail: e.target.value })}
                    />
                  );
                if (label === "Pause video on click" && video.hotspot)
                  return (
                    <button
                      className="figmaBoundButton"
                      aria-label="Pause video"
                      aria-pressed={video.hotspot.pause}
                      onClick={() => video.updateHotspot({ pause: !video.hotspot?.pause })}
                    >
                      {video.hotspot.pause ? "On" : "Off"}
                    </button>
                  );
                return null;
              },
              videoUpload:
                lesson?.slide_category === "video" && !lesson.tags.includes("intro") ? (
                  <LessonVideoUpload
                    key={lesson.id}
                    courseId={selected}
                    lessonId={lesson.id}
                    onComplete={reload}
                    ready={Boolean(lesson.videoReady)}
                    onMessage={setNotice}
                  />
                ) : null,
              video: lesson ? (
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
              ) : null,
              questionText: (type, placeholder) => (
                <textarea
                  className="figmaStudioSlideText"
                  aria-label="Question"
                  placeholder={placeholder}
                  maxLength={2000}
                  style={type}
                  value={question?.type ? question.text : ""}
                  onChange={(event) => edits.text(event.target.value)}
                />
              ),
              answerText: (index, type) => {
                const answer = question?.type ? question.answers[index] : undefined;
                return (
                  <input
                    className="figmaStudioSlideText"
                    aria-label={`Answer ${index + 1}`}
                    placeholder="Answer"
                    maxLength={2000}
                    style={type}
                    // True / false answers are the words True and False.
                    readOnly={question?.type === "truefalse"}
                    value={answer?.text ?? ""}
                    onChange={(event) => edits.answer(index, event.target.value)}
                  />
                );
              },
              passMark: (
                <select
                  className="figmaStudioSelectControl"
                  aria-label="Pass mark %"
                  value={quiz.passMark ?? policy?.passMark ?? 70}
                  onChange={(event) => quiz.setPassMark(Number(event.target.value))}
                >
                  {PERCENTS.map((value) => (
                    <option key={value} value={value}>
                      {value}%
                    </option>
                  ))}
                </select>
              ),
              attempts: (
                <select
                  className="figmaStudioSelectControl"
                  aria-label="Attempts"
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
              ),
            },
          ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      editorFrames,
      course,
      lesson,
      lessonId,
      tab,
      working,
      session,
      selected,
      slideLesson,
      builder,
      slide,
      imageOpen,
      quizLesson,
      quiz,
      question,
      policy,
      videoLesson,
      video,
      edits,
      videoTime,
      seek,
      intro,
      title,
      sectionTitle,
      price,
      students,
      analytics,
      days,
    ],
  );

  const nodes = editorFrames
    ? (Object.fromEntries(
        DEVICES.map((device) => [
          device,
          // A builder lesson's pending reviews sit below the builder, never over it.
          studioSlot(editorFrames, device, "panel"),
        ]),
      ) as Partial<Record<Device, string>>)
    : {};
  return (
    <>
      {editing && editorFrames ? (
        <FigmaLayoutView
          layouts={editorFrames}
          bindings={editorBindings}
          overlay={
            live &&
            (lessonReviews.length ||
              videoLesson ||
              ["document", "download"].includes(lesson?.slide_category ?? ""))
              ? { nodes, element: live, label: lesson?.name, place: "below" }
              : undefined
          }
        />
      ) : (
        <FigmaLayoutView layouts={homeFrames} bindings={homeBindings} />
      )}
      {addDialog}
      {(quizLesson || videoLesson) && !error && edits.incomplete.length ? (
        // Only complete questions are saved; the page says which are waiting.
        <p className="figmaExactStatus" role="status">
          {edits.incomplete.length === 1
            ? `Question ${edits.incomplete[0]} saves once it has its question, two answers and a correct answer.`
            : `Questions ${edits.incomplete.join(", ")} save once each has its question, two answers and a correct answer.`}
        </p>
      ) : null}
      {error && (
        <p className="figmaExactStatus" role="alert">
          {error}
          {session.state === "error" &&
            tab === "Lesson editor" &&
            (slideLesson || quizLesson || videoLesson) && (
              <button
                type="button"
                onClick={() => void (slideLesson ? builder : quizLesson ? quiz : video).retry()}
              >
                Retry save
              </button>
            )}
        </p>
      )}
      {notice && (
        <p className="figmaExactStatus" role="status">
          {notice}
        </p>
      )}
    </>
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

/** The outline's "Upload intro" box: a file picker over the frame's own box and labels. */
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
    <label className="figmaStudioFileControl" aria-busy={uploading}>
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

/** The main video picker lives in the frame's Mux upload slot. */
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
    <label
      className={ready ? "figmaStudioReplaceVideo" : "figmaStudioFileControl"}
      aria-busy={uploading}
    >
      {ready && "Replace video"}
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
      className="figmaStudioHotspot"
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
        <span data-resize className="figmaStudioHotspotLabel">
          {h.label || "Hotspot"} · drag to place, resize
        </span>
      )}
    </button>
  );
}
