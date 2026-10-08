"use client";

import Link from "next/link";
import { CourseVideo } from "../../course-video";
import { LessonNotes } from "./lesson-notes";
import "./lesson-workspace.css";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  formatLessonDuration,
  humanize,
} from "../../academy-components";

type LessonProgress = {
  status: "not_started" | "in_progress" | "completed";
  percent: number;
  version: number;
  startedAt: string | null;
  completedAt: string | null;
};

type LearnerLesson = {
  id: string;
  slug: string;
  title: string;
  description: string;
  lessonType: string;
  articleBody: string | null;
  durationMs: number;
  position: number;
  progress: LessonProgress;
  playback: null | {
    status: "request_required";
  };
};

type LearnerModule = {
  id: string;
  title: string;
  summary: string;
  position: number;
  lessons: LearnerLesson[];
};

type LearnerCoursePayload = {
  course: {
    id: string;
    slug: string;
    title: string;
    shortDescription: string;
    description: string;
    prerequisites: string;
    essentials: string;
    recommendedTools: string;
    audience: string;
    level: string;
    estimatedDurationMinutes: number | null;
    academyChannelName: string;
    academyChannelSlug: string;
    instructorName: string | null;
    modules: LearnerModule[];
  };
  enrollment: {
    id: string;
    status: "active" | "completed";
    progressPercent: number;
    enrolledAt: string;
    completedAt: string | null;
    version: number;
  };
  commerce: {
    configured: boolean;
    mode: "test" | null;
    paidAccessAvailable: boolean;
  };
};

type ProgressResult = {
  progress: {
    id: string;
    status: "in_progress" | "completed";
    percent: number;
    version: number;
    startedAt: string;
    completedAt: string | null;
  };
  enrollmentStatus: "active" | "completed";
  replayed: boolean;
  playback: {
    available: false;
    paidAccessAvailable: boolean;
  };
};

type ApiMessage = {
  error?: string;
  message?: string;
};

export function LearnerCourseExperience({
  courseId,
  learnerName,
  initialLessonId = "",
}: {
  courseId: string;
  learnerName: string;
  initialLessonId?: string;
}) {
  const [payload, setPayload] = useState<LearnerCoursePayload | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState(initialLessonId);
  const [tab, setTab] = useState<"overview" | "notes" | "transcript">("overview");
  const [notesDirty, setNotesDirty] = useState(false);
  const [playableLessonId, setPlayableLessonId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadCourse = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/academy/learner/courses/${encodeURIComponent(courseId)}`,
        { cache: "no-store", headers: { accept: "application/json" } },
      );
      const result = await response.json().catch(() => null) as
        | LearnerCoursePayload
        | ApiMessage
        | null;
      if (!response.ok || !result || !("course" in result)) {
        throw new Error(
          result && "message" in result && result.message
            ? result.message
            : "This enrolled course could not be opened.",
        );
      }
      const lessons = result.course.modules.flatMap((moduleRecord) =>
        moduleRecord.lessons
      );
      const firstLesson =
        lessons.find((lesson) => lesson.progress.status !== "completed") ??
        lessons[0];
      setPayload(result);
      setSelectedLessonId((current) =>
        lessons.some((lesson) => lesson.id === current)
          ? current
          : firstLesson?.id ?? ""
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "This enrolled course could not be opened.",
      );
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadCourse();
  }, [loadCourse]);

  const lessons = useMemo(
    () => payload?.course.modules.flatMap((moduleRecord) => moduleRecord.lessons) ?? [],
    [payload],
  );
  const selectedLesson =
    lessons.find((lesson) => lesson.id === selectedLessonId) ?? lessons[0] ?? null;

  const selectLesson = (lessonId: string) => {
    if (lessonId === selectedLesson?.id) return;
    if (notesDirty && !window.confirm("Leave this lesson and discard your unsaved notes?")) return;
    setNotesDirty(false);
    setSelectedLessonId(lessonId);
    setTab("overview");
    const url = new URL(window.location.href);
    url.searchParams.set("lesson", lessonId);
    window.history.replaceState(window.history.state, "", url);
  };

  const nextLesson = selectedLesson ? lessons[lessons.findIndex((lesson) => lesson.id === selectedLesson.id) + 1] : null;

  const progressSaved = useCallback(
    (
      lessonId: string,
      progress: ProgressResult["progress"],
      enrollmentStatus: ProgressResult["enrollmentStatus"],
    ) => {
      setPayload((current) => {
        if (!current) return current;
        const modules = current.course.modules.map((moduleRecord) => ({
          ...moduleRecord,
          lessons: moduleRecord.lessons.map((lesson) =>
            lesson.id === lessonId
              ? {
                  ...lesson,
                  progress: {
                    status: progress.status,
                    percent: progress.percent,
                    version: progress.version,
                    startedAt: progress.startedAt,
                    completedAt: progress.completedAt,
                  },
                }
              : lesson
          ),
        }));
        const updatedLessons = modules.flatMap((moduleRecord) => moduleRecord.lessons);
        const progressPercent = updatedLessons.length
          ? Math.round(
              updatedLessons.reduce(
                (total, lesson) => total + lesson.progress.percent,
                0,
              ) / updatedLessons.length,
            )
          : 0;
        return {
          ...current,
          course: { ...current.course, modules },
          enrollment: {
            ...current.enrollment,
            status: enrollmentStatus,
            progressPercent,
          },
        };
      });
    },
    [],
  );

  if (loading) {
    return (
      <section className="academyLearnStatus" aria-live="polite">
        <span>LEARNER COURSE</span>
        <h1>Opening your course…</h1>
        <p>Verifying enrollment and published lesson access.</p>
      </section>
    );
  }

  if (error || !payload) {
    return (
      <section className="academyLearnStatus">
        <span>COURSE ACCESS</span>
        <h1>This course could not be opened.</h1>
        <p>{error || "No verified enrollment record was returned."}</p>
        <div><button type="button" onClick={() => void loadCourse()}>Try again</button><Link href="/academy/library">Return to my library</Link><Link href="/academy">Browse Academy</Link></div>
      </section>
    );
  }

  const completedCount = lessons.filter((lesson) => lesson.progress.status === "completed").length;
  const lessonNumber = lessons.findIndex((lesson) => lesson.id === selectedLesson?.id) + 1;

  return (
    <div className="academyLessonBeta">
      <section className="betaCourseContext">
        <nav className="betaBreadcrumbs" aria-label="Breadcrumb">
          <Link href="/academy">Learn</Link><span>/</span>
          <Link href="/academy/library">My learning</Link><span>/</span>
          <span>{payload.course.title}</span>
        </nav>
        <div className="betaCourseHeading">
          <div><p>{payload.course.academyChannelName}{payload.course.level && ` / ${humanize(payload.course.level)}`}</p><h1>{payload.course.title}</h1></div>
          <div className="betaCourseLinks">
            <Link href={`/academy/courses/${encodeURIComponent(payload.course.slug)}`}>View course details</Link>
            <Link className="betaSecondaryAction" href="/academy/library"><LessonIcon name="book-open" />My learning</Link>
          </div>
        </div>
      </section>
      {selectedLesson ? (
        <section className="betaLessonGrid">
          <article className="academyLessonPane betaLessonContent">
            {selectedLesson.lessonType === "article" ? (
              selectedLesson.articleBody ? (
                <div className="academyArticleBody">{selectedLesson.articleBody}</div>
              ) : <div className="betaLessonUnavailable"><h2>Article unavailable</h2><p>This lesson does not include published article text.</p></div>
            ) : selectedLesson.lessonType === "video" ? (
              <CourseVideo key={selectedLesson.id} onReady={() => setPlayableLessonId(selectedLesson.id)} title={selectedLesson.title} resumeEndpoint={`/api/academy/learner/courses/${encodeURIComponent(payload.course.id)}/lessons/${encodeURIComponent(selectedLesson.id)}/resume`} endpoint={`/api/academy/learner/courses/${encodeURIComponent(payload.course.id)}/lessons/${encodeURIComponent(selectedLesson.id)}/playback`} />
            ) : <div className="betaLessonUnavailable"><h2>Lesson format unavailable</h2><p>This published format is not yet available in the learner experience.</p></div>}

            <div className="betaLessonHeading">
              <div><p>LESSON {String(lessonNumber).padStart(2, "0")} OF {String(lessons.length).padStart(2, "0")}</p><h2>{selectedLesson.title}</h2></div>
              {((selectedLesson.lessonType === "article" && selectedLesson.articleBody) || (selectedLesson.lessonType === "video" && playableLessonId === selectedLesson.id)) && (
                <LessonProgressControls key={selectedLesson.id + ":" + selectedLesson.progress.version} courseId={payload.course.id} enrollmentStatus={payload.enrollment.status} lesson={selectedLesson} onSaved={progressSaved} onRefresh={async () => {
                  if (notesDirty && !window.confirm("Refresh this course and discard your unsaved notes?")) return;
                  setNotesDirty(false);
                  await loadCourse();
                }} />
              )}
            </div>
            <div className="betaLessonTabs" role="tablist" aria-label="Lesson details">
              {([["overview", "Overview"], ["notes", "My notes"], ["transcript", "Transcript"]] as const).map(([key, label], index, tabs) => (
                <button type="button" key={key} id={`lesson-tab-${key}`} role="tab" aria-selected={tab === key} aria-controls={`lesson-panel-${key}`} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)} onKeyDown={(event) => {
                  const nextIndex = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
                  if (nextIndex >= 0) { event.preventDefault(); setTab(tabs[nextIndex][0]); document.getElementById(`lesson-tab-${tabs[nextIndex][0]}`)?.focus(); }
                }}>{label}</button>
              ))}
            </div>
            <section className="betaLessonDetail" id="lesson-panel-overview" role="tabpanel" aria-labelledby="lesson-tab-overview" tabIndex={0} hidden={tab !== "overview"}>
              <p>{selectedLesson.description || payload.course.shortDescription || "No overview has been published for this lesson."}</p>
              {payload.course.instructorName && <div className="betaInstructor"><span>COURSE INSTRUCTOR</span><h3>{payload.course.instructorName}</h3></div>}
            </section>
            <section className="betaLessonDetail" id="lesson-panel-notes" role="tabpanel" aria-labelledby="lesson-tab-notes" tabIndex={0} hidden={tab !== "notes"}>
              <LessonNotes key={`${courseId}:${selectedLesson.id}`} courseId={courseId} lessonId={selectedLesson.id} onDirtyChange={setNotesDirty} />
            </section>
            <section className="betaLessonDetail" id="lesson-panel-transcript" role="tabpanel" aria-labelledby="lesson-tab-transcript" tabIndex={0} hidden={tab !== "transcript"}>
              <p>{selectedLesson.lessonType === "article" ? "This is a reading lesson. The full article appears above." : "A transcript has not been published for this lesson."}</p>
            </section>
            <div className="betaNextLesson">
              <div><p>{nextLesson ? "UP NEXT" : "END OF COURSE"}</p><h3>{nextLesson?.title ?? "You’ve reached the final lesson."}</h3></div>
              {nextLesson ? <button type="button" className="betaSecondaryAction" onClick={() => selectLesson(nextLesson.id)}>Continue to next lesson →</button> : <Link className="betaSecondaryAction" href="/academy/library">My learning</Link>}
            </div>
          </article>
          <aside className="academyLearnOutline betaCourseSidebar" aria-label="Your course">
            <div className="betaCurriculum">
              <header><h2>Your course</h2><p>{lessons.length} lessons{payload.course.estimatedDurationMinutes ? ` · ${payload.course.estimatedDurationMinutes} min` : ""}{payload.course.level ? ` · ${humanize(payload.course.level)}` : ""}</p>
                <progress value={completedCount} max={Math.max(1, lessons.length)} aria-label="Completed lessons" />
                <small aria-live="polite">{completedCount} of {lessons.length} lessons complete</small>
              </header>
              <nav aria-label="Course lessons">
                {payload.course.modules.map((moduleRecord) => <section key={moduleRecord.id} className="betaModule">
                  {payload.course.modules.length > 1 && <h3>{moduleRecord.title}</h3>}
                  <ol>{moduleRecord.lessons.map((lesson) => {
                    const number = lessons.findIndex((item) => item.id === lesson.id) + 1;
                    const completed = lesson.progress.status === "completed";
                    return <li key={lesson.id}><button type="button" aria-current={lesson.id === selectedLesson.id ? "step" : undefined} onClick={() => selectLesson(lesson.id)}>
                      <span className={`betaLessonNumber ${completed ? "isComplete" : ""}`} aria-hidden="true">{completed ? <LessonIcon name="check" /> : String(number).padStart(2, "0")}</span>
                      <span><b>{lesson.title}</b><small>{formatLessonDuration(lesson.durationMs) || humanize(lesson.lessonType)}{lesson.id === selectedLesson.id ? " · Current lesson" : ""}{completed ? " · Complete" : lesson.progress.percent > 0 ? ` · ${lesson.progress.percent}%` : ""}</small></span>
                    </button></li>;
                  })}</ol>
                </section>)}
              </nav>
            </div>
            <section className="betaCoursePreparation"><h2>Before you begin</h2>
              <details><summary>Essentials</summary><p>{payload.course.essentials?.trim() || "No required materials have been listed."}</p><p>{payload.course.prerequisites?.trim() || "No prerequisites have been listed."}</p>{payload.course.audience && <p>{payload.course.audience}</p>}</details>
              <details><summary>Recommended Tools</summary><p>{payload.course.recommendedTools?.trim() || "No optional tools have been listed."}</p></details>
            </section>
            <section className="betaResponsibility"><h2><LessonIcon name="shield-check" />Responsibility comes first.</h2><p>This course supports, but does not replace, in-person instruction. Follow local laws and your range’s safety rules.</p></section>
            <p className="betaLearnerIdentity">Learning as {learnerName} · <Link href="/account">My account</Link></p>
          </aside>
        </section>
      ) : <section className="betaLessonUnavailable"><h2>No published lessons are available.</h2><p>Your enrollment is valid. Return to My learning to explore your courses.</p><Link href="/academy/library">My learning</Link></section>}
    </div>
  );
}

function LessonIcon({ name }: { name: "book-open" | "check" | "shield-check" }) {
  // Icons are the original approved Figma assets; intrinsic SVG dimensions are retained.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="betaLessonIcon" src={`/academy/lesson-ui/${name}.svg`} alt="" />;
}

function LessonProgressControls({
  courseId,
  enrollmentStatus,
  lesson,
  onSaved,
  onRefresh,
}: {
  courseId: string;
  enrollmentStatus: "active" | "completed";
  lesson: LearnerLesson;
  onSaved: (
    lessonId: string,
    progress: ProgressResult["progress"],
    enrollmentStatus: ProgressResult["enrollmentStatus"],
  ) => void;
  onRefresh: () => Promise<void>;
}) {
  const current = clampProgress(lesson.progress.percent);
  const [target, setTarget] = useState(current === 0 ? 10 : current);
  const [working, setWorking] = useState<"save" | "complete" | "">("");
  const [error, setError] = useState("");
  const pendingEvent = useRef<{ id: string; target: number } | null>(null);
  const complete =
    enrollmentStatus === "completed" ||
    lesson.progress.status === "completed" ||
    current === 100;

  const record = async (requestedPercent: number) => {
    const progressPercent = Math.max(current, Math.min(100, requestedPercent));
    const priorEvent = pendingEvent.current;
    const event =
      priorEvent?.target === progressPercent
        ? priorEvent
        : { id: crypto.randomUUID(), target: progressPercent };
    pendingEvent.current = event;
    setWorking(progressPercent === 100 ? "complete" : "save");
    setError("");

    try {
      const response = await fetch(
        `/api/academy/learner/courses/${encodeURIComponent(courseId)}/progress`,
        {
          method: "POST",
          cache: "no-store",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            lessonId: lesson.id,
            eventId: event.id,
            progressPercent,
            expectedVersion: lesson.progress.version,
          }),
        },
      );
      const result = await response.json().catch(() => null) as
        | ProgressResult
        | ApiMessage
        | null;
      if (!response.ok || !result || !("progress" in result)) {
        throw new Error(
          result && "message" in result && result.message
            ? result.message
            : "Lesson progress could not be saved.",
        );
      }
      pendingEvent.current = null;
      onSaved(lesson.id, result.progress, result.enrollmentStatus);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Lesson progress could not be saved.",
      );
    } finally {
      setWorking("");
    }
  };

  if (complete) return <p className="betaCompleted" role="status"><LessonIcon name="check" />Lesson complete</p>;

  return (
    <div className="betaProgressControls">
      <button className="betaPrimaryAction" type="button" aria-label="Mark lesson complete" disabled={Boolean(working)} onClick={() => void record(100)}><LessonIcon name="check" />{working === "complete" ? "Completing…" : "Mark complete"}</button>
      <details><summary>Update lesson progress</summary><div className="betaManualProgress">
        <label htmlFor={"lesson-progress-" + lesson.id}>Lesson progress <output>{target}%</output></label>
        <input id={"lesson-progress-" + lesson.id} type="range" min={current} max="100" step="10" value={target} onChange={(event) => setTarget(Number(event.target.value))} />
        <button type="button" className="betaSecondaryAction" disabled={Boolean(working) || target <= current} onClick={() => void record(target)}>{working === "save" ? "Saving…" : "Save progress"}</button>
        <p>Save how far you’ve worked through this lesson. Each update checks the latest lesson version.</p>
      </div></details>
      {error && <div className="betaLessonError" role="alert"><p>{error}</p><button type="button" onClick={() => void onRefresh()}>Refresh course</button></div>}
    </div>
  );
}

function clampProgress(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}
