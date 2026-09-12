"use client";

import Link from "next/link";
import { CourseVideo } from "../../course-video";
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
  const [section, setSection] = useState<"outline" | "essentials" | "tools">("outline");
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
        <div><Link href="/academy/library">Return to my library</Link><Link href="/academy">Browse Academy</Link></div>
      </section>
    );
  }

  return (
    <>
      <section className="academyLearnHero">
        <div className="academyBreadcrumbs">
          <Link href="/academy">Academy</Link><span>→</span>
          <Link href="/academy/library">My library</Link><span>→</span>
          <b>{payload.course.title}</b>
        </div>
        <div className="academyLearnHeroGrid">
          <div>
            <p className="eyebrow red">{payload.course.academyChannelName} · ENROLLED COURSE</p>
            <h1>{payload.course.title}</h1>
            {payload.course.shortDescription && <p>{payload.course.shortDescription}</p>}
          </div>
          <div className="academyLearnSummary">
            <small>Signed in learner</small><b>{learnerName}</b>
            <div><span>{humanize(payload.enrollment.status)}</span><strong>{clampProgress(payload.enrollment.progressPercent)}%</strong></div>
            <div className="academyProgressTrack" aria-label={clampProgress(payload.enrollment.progressPercent) + "% complete"}><i style={{ width: clampProgress(payload.enrollment.progressPercent) + "%" }} /></div>
          </div>
        </div>
      </section>

      {selectedLesson ? (
        <section className="academyLearnWorkspace">
          <article className="academyLessonPane">
            <header>
              <div>
                <p>{humanize(selectedLesson.lessonType)}</p>
                <h2>{selectedLesson.title}</h2>
                {selectedLesson.description && <span>{selectedLesson.description}</span>}
              </div>
              {formatLessonDuration(selectedLesson.durationMs) && (
                <time>{formatLessonDuration(selectedLesson.durationMs)}</time>
              )}
            </header>

            {selectedLesson.lessonType === "article" ? (
              selectedLesson.articleBody ? (
                <div className="academyArticleBody">{selectedLesson.articleBody}</div>
              ) : (
                <div className="academyLessonUnavailable">
                  <b>ARTICLE UNAVAILABLE</b>
                  <p>This published lesson does not include learner article text.</p>
                </div>
              )
            ) : selectedLesson.lessonType === "video" ? (
              <CourseVideo key={selectedLesson.id} onReady={() => setPlayableLessonId(selectedLesson.id)} title={selectedLesson.title} endpoint={`/api/academy/learner/courses/${encodeURIComponent(payload.course.id)}/lessons/${encodeURIComponent(selectedLesson.id)}/playback`} />
            ) : (
              <div className="academyLessonUnavailable">
                <b>LESSON FORMAT UNAVAILABLE</b>
                <p>This published lesson format is not available in the learner experience.</p>
              </div>
            )}

            {((selectedLesson.lessonType === "article" && selectedLesson.articleBody) || (selectedLesson.lessonType === "video" && playableLessonId === selectedLesson.id)) && (
              <LessonProgressControls
                key={selectedLesson.id + ":" + selectedLesson.progress.version}
                courseId={payload.course.id}
                enrollmentStatus={payload.enrollment.status}
                lesson={selectedLesson}
                onSaved={progressSaved}
                onRefresh={loadCourse}
              />
            )}
          </article>
          <section className="academyUpNext" aria-label="Next lesson">
            <div><p>{nextLesson ? "UP NEXT" : "END OF OUTLINE"}</p><h2>{nextLesson?.title ?? "You’ve reached the final lesson."}</h2>
              <span>{nextLesson ? formatLessonDuration(nextLesson.durationMs) : "Review the course outline to revisit a lesson. Your saved progress stays separate."}</span></div>
            {nextLesson && <button type="button" onClick={() => { setSelectedLessonId(nextLesson.id); document.querySelector(".academyLessonPane")?.scrollIntoView({ block: "start" }); }}>Continue to next lesson →</button>}
          </section>
          <aside className="academyLearnOutline">
            <nav className="academyCourseMenu" aria-label="Course information">
              {([["outline", "Course Outline"], ["essentials", "Essentials"], ["tools", "Recommended Tools"]] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={section === key} aria-controls={`course-${key}`} onClick={() => setSection(key)}>{label}</button>)}
            </nav>
            <div id="course-outline" hidden={section !== "outline"}>
            <header><p>COURSE OUTLINE</p><h2>Published lessons</h2></header>
            <nav aria-label="Course lessons">
              {payload.course.modules.map((moduleRecord, moduleIndex) => (
                <section key={moduleRecord.id}>
                  <div><span>{String(moduleIndex + 1).padStart(2, "0")}</span><b>{moduleRecord.title}</b></div>
                  {moduleRecord.summary && <p>{moduleRecord.summary}</p>}
                  <ol>
                    {moduleRecord.lessons.map((lesson) => (
                      <li key={lesson.id}>
                        <button
                          className={lesson.id === selectedLesson.id ? "selected" : ""}
                          type="button"
                          onClick={() => setSelectedLessonId(lesson.id)}
                        >
                          <span>
                            <small>{humanize(lesson.lessonType)}</small>
                            <b>{lesson.title}</b>
                          </span>
                          <i className={lesson.progress.status}>
                            {lesson.progress.status === "completed"
                              ? "Complete"
                              : lesson.progress.percent > 0
                                ? lesson.progress.percent + "%"
                                : "Start"}
                          </i>
                        </button>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </nav>
            </div>
            <section id="course-essentials" hidden={section !== "essentials"} className="academyCourseInformation">
              <h2>Essentials</h2>
              <h3>Required materials and preparation</h3>
              <p>{payload.course.essentials?.trim() || "No required materials have been listed for this course."}</p>
              <h3>Before you begin</h3>
              <p>{payload.course.prerequisites?.trim() || "No prerequisites have been supplied for this course."}</p>
              {payload.course.audience?.trim() && <><h3>Who this course is for</h3><p>{payload.course.audience}</p></>}
            </section>
            <section id="course-tools" hidden={section !== "tools"} className="academyCourseInformation">
              <h2>Recommended Tools</h2>
              <p>{payload.course.recommendedTools?.trim() || "No optional tools have been listed for this course yet."}</p>
            </section>
          </aside>

        </section>
      ) : (
        <section className="academyLearnStatus compact">
          <span>COURSE CONTENT</span>
          <h1>No published lessons are available.</h1>
          <p>Your enrollment is valid, but this course returned no approved learner lessons.</p>
          <div><Link href="/academy/library">Return to my library</Link></div>
        </section>
      )}
    </>
  );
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

  if (complete) {
    return (
      <div className="academyProgressControls complete">
        <span>LESSON COMPLETE</span>
        <b>100%</b>
        <p>This completion is recorded against your signed-in enrollment.</p>
      </div>
    );
  }

  return (
    <div className="academyProgressControls">
      <div>
        <label htmlFor={"lesson-progress-" + lesson.id}>Lesson progress</label>
        <output htmlFor={"lesson-progress-" + lesson.id}>{target}%</output>
      </div>
      <input
        id={"lesson-progress-" + lesson.id}
        type="range"
        min={current}
        max="100"
        step="10"
        value={target}
        onChange={(event) => setTarget(Number(event.target.value))}
      />
      <div className="academyProgressActions">
        <button
          type="button"
          disabled={Boolean(working) || target <= current}
          onClick={() => void record(target)}
        >
          {working === "save" ? "Saving…" : "Save progress"}
        </button>
        <button
          className="complete"
          type="button"
          disabled={Boolean(working)}
          onClick={() => void record(100)}
        >
          {working === "complete" ? "Completing…" : "Mark lesson complete"}
        </button>
      </div>
      <p>Progress can move forward only. Each update checks the latest lesson version.</p>
      {error && (
        <div className="academyProgressError" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void onRefresh()}>Refresh course</button>
        </div>
      )}
    </div>
  );
}

function clampProgress(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}
