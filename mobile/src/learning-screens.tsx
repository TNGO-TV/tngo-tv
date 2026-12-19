import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Action, Copy, palette } from "./foundations.tsx";
import { AppError, errorMessage } from "./contracts.ts";
import { useResource } from "./screen-data.ts";
import { usePublicResource } from "./public-resource.ts";
import { completeLesson, loadLearnerCourse, loadLesson, type LearnerCourse } from "./learning.ts";
import type { createTransport } from "./transport.ts";
import { Player } from "./player.tsx";
import { LessonPlaybackAccess } from "./lesson-playback-access.ts";
import { useThemeColors, useThemeMode, ThemeModeContext } from "./theme.ts";
import { fetchLessonContent, lessonBase, timeLabel } from "./lesson-tools.ts";
import {
  ForumPanel,
  NotesPanel,
  ResourcesPanel,
  ToolError,
  TranscriptPanel,
} from "./lesson-panels.tsx";
import { LessonFileView } from "./lesson-files.tsx";
import { LessonQuiz } from "./lesson-quiz.tsx";

type Api = ReturnType<typeof createTransport>;
function Failure({
  error,
  retry,
  light = true,
}: {
  error: unknown;
  retry: () => void;
  light?: boolean;
}) {
  return (
    <View style={{ gap: 16 }}>
      <Copy mode={light ? "light" : "dark"}>
        {error instanceof AppError ? errorMessage[error.code] : errorMessage.UNAVAILABLE}
      </Copy>
      <Action label="Retry" secondary mode={light ? "light" : "dark"} onPress={retry} />
    </View>
  );
}
function CourseContent({
  course,
  current,
  onLesson,
  light = true,
}: {
  course: LearnerCourse;
  current?: string;
  onLesson: (id: string) => void;
  light?: boolean;
}) {
  const colors = useThemeColors();
  const inheritedMode = useThemeMode();
  const mode = light ? inheritedMode : "dark";
  const [closed, setClosed] = useState<Set<string>>(
    () =>
      new Set(
        course.modules
          .filter((module, index) =>
            current ? !module.lessons.some((lesson) => lesson.id === current) : index !== 0,
          )
          .map((module) => module.id),
      ),
  );
  return (
    <View style={{ gap: 8 }}>
      {course.modules
        .filter((module) => module.lessons.length)
        .map((module) => (
          <View key={module.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: !closed.has(module.id) }}
              onPress={() =>
                setClosed((previous) => {
                  const next = new Set(previous);
                  if (next.has(module.id)) next.delete(module.id);
                  else next.add(module.id);
                  return next;
                })
              }
              style={{
                paddingHorizontal: 16,
                paddingVertical: 14,
                backgroundColor: palette[mode].panel,
              }}
            >
              <Copy kind="title" mode={mode}>
                {module.title}
              </Copy>
            </Pressable>
            {!closed.has(module.id) &&
              module.lessons.map((lesson) => (
                <Pressable
                  key={lesson.id}
                  accessibilityRole="button"
                  accessibilityLabel={lesson.title}
                  accessibilityState={{
                    selected: current === lesson.id,
                    disabled: !lesson.available,
                  }}
                  disabled={!lesson.available}
                  onPress={() => onLesson(lesson.id)}
                  style={{
                    padding: 16,
                    paddingVertical: 12,
                    borderRadius: 0,
                    gap: 8,
                    backgroundColor: current === lesson.id ? colors.raised : palette[mode].page,
                  }}
                >
                  <Copy kind="small" mode={mode}>
                    {lesson.title}
                  </Copy>
                  {lesson.completed && (
                    <Copy kind="small" mode={mode} muted>
                      Completed
                    </Copy>
                  )}
                </Pressable>
              ))}
          </View>
        ))}
    </View>
  );
}
export function LearnerCourseScreen({
  api,
  id,
  onLesson,
  publicCourse,
}: {
  api: Api;
  id: string;
  onLesson: (id: string) => void;
  publicCourse: () => void;
}) {
  const colors = useThemeColors();
  const resource = usePublicResource(
    useCallback((signal) => loadLearnerCourse(api, id, signal), [api, id]),
  );
  const course = resource.data;
  return (
    <View testID="learner-course-screen">
      {resource.error ? (
        <View style={{ padding: 20, gap: 16 }}>
          <Failure error={resource.error} retry={resource.retry} light />
          {resource.error instanceof AppError && resource.error.code === "NOT_FOUND" && (
            <Action label="View course" mode="light" onPress={publicCourse} />
          )}
        </View>
      ) : !course ? (
        <ActivityIndicator accessibilityLabel="Loading" />
      ) : (
        <>
          <View
            style={{
              paddingHorizontal: 20,
              paddingVertical: 28,
              gap: 14,
              backgroundColor: colors.page,
            }}
          >
            {!!course.channel && (
              <Copy kind="small" muted>
                {course.channel}
              </Copy>
            )}
            <Copy kind="h2">{course.title}</Copy>
            {!!course.summary && <Copy muted>{course.summary}</Copy>}
            {!!course.instructor && <Copy kind="small">{course.instructor}</Copy>}
          </View>
          <View style={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: 48, gap: 32 }}>
            {course.outcomes.length > 0 && (
              <View style={{ gap: 20 }}>
                <Copy kind="h2" mode="light">
                  What you&apos;ll learn
                </Copy>
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 0,
                    paddingHorizontal: 16,
                    paddingVertical: 24,
                    gap: 16,
                  }}
                >
                  {course.outcomes.map((item, index) => (
                    <Copy key={index} mode="light">
                      {item}
                    </Copy>
                  ))}
                </View>
              </View>
            )}
            {course.modules.some((m) => m.lessons.length) && (
              <View style={{ gap: 20 }}>
                <Copy kind="h2" mode="light">
                  Course content
                </Copy>
                <CourseContent course={course} onLesson={onLesson} light />
              </View>
            )}
            {!!course.requirements && (
              <View style={{ gap: 20 }}>
                <Copy kind="h2" mode="light">
                  Requirements
                </Copy>
                <Copy mode="light">{course.requirements}</Copy>
              </View>
            )}
            {!!course.description && (
              <View style={{ gap: 20 }}>
                <Copy kind="h2" mode="light">
                  Description
                </Copy>
                <Copy mode="light">{course.description}</Copy>
              </View>
            )}
          </View>
        </>
      )}
    </View>
  );
}
export function LessonScreen({
  api,
  courseId,
  lessonId,
  onLesson,
  back,
}: {
  api: Api;
  courseId: string;
  lessonId: string;
  onLesson: (id: string) => void;
  back: () => void;
}) {
  const resource = useResource(
    useCallback((signal) => loadLesson(api, courseId, lessonId, signal), [api, courseId, lessonId]),
  );
  return (
    <View style={{ padding: 20, gap: 24 }}>
      {resource.error ? (
        <Failure error={resource.error} retry={resource.retry} />
      ) : !resource.data ? (
        <ActivityIndicator accessibilityLabel="Loading" />
      ) : (
        <LessonBody api={api} data={resource.data} onLesson={onLesson} back={back} />
      )}
    </View>
  );
}
function LessonBody({
  api,
  data,
  onLesson,
  back,
}: {
  api: Api;
  data: Awaited<ReturnType<typeof loadLesson>>;
  onLesson: (id: string) => void;
  back: () => void;
}) {
  const colors = useThemeColors();
  const courseId = data.course.id,
    lessonId = data.lesson.id;
  let base: string | null = null;
  try {
    base = lessonBase(courseId, lessonId);
  } catch {
    base = null;
  }
  const content = useResource(
    useCallback(
      (signal) =>
        base ? fetchLessonContent(api, courseId, lessonId, signal) : Promise.resolve(null),
      [api, base, courseId, lessonId],
    ),
  );
  const validation = usePublicResource(
    useCallback(
      async (signal) => {
        const next = await loadLesson(api, courseId, lessonId, signal);
        // Keep editor/assessment identity stable; a changed lesson type needs an
        // explicit revisit, not an automatic reset of an uncertain submission.
        if (next.lesson.type !== data.lesson.type) throw new AppError("CONFLICT");
        return next;
      },
      [api, courseId, lessonId, data.lesson.type],
    ),
  );
  const accessible = !!validation.data;
  const current = validation.data ?? data;
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [seconds, setSeconds] = useState(0),
    [seekTo, setSeekTo] = useState<{ seconds: number; revision: number }>();
  const [tab, setTab] = useState("Content"),
    [visited, setVisited] = useState(["Content"]);
  const seek = (value: number) =>
    setSeekTo((previous) => ({ seconds: value, revision: (previous?.revision ?? 0) + 1 }));
  const busy = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current?.abort();
  }, []);
  const course = current.course;
  const lessons = course.modules.flatMap((m) => m.lessons).filter((l) => l.available);
  const index = lessons.findIndex((l) => l.id === lessonId);
  const lesson = lessons[index];
  const markComplete = async () => {
    if (!accessible || busy.current || !controller.current) return;
    busy.current = true;
    setPending(true);
    setError(undefined);
    try {
      await completeLesson(api, course, lessonId, controller.current.signal);
      if (!controller.current.signal.aborted) validation.retry();
    } catch (reason) {
      if (!controller.current.signal.aborted) setError(reason);
    } finally {
      busy.current = false;
      if (!controller.current.signal.aborted) setPending(false);
    }
  };
  const refreshProgress = () => validation.retry();
  const retryAccess = () => {
    setFailed(false);
    setError(undefined);
    validation.retry();
  };
  const tabs = [
    "Content",
    ...(data.lesson.description || content.data?.chapters.length ? ["Overview"] : []),
    ...(base
      ? [
          "My notes",
          ...(data.manifest ? ["Transcript"] : []),
          ...(content.data?.resources.length ? ["Resources"] : []),
          "Q&A",
        ]
      : []),
  ];
  return (
    <>
      {!accessible && <Action label="Back to course" secondary onPress={back} />}
      {validation.error ? (
        <Failure error={validation.error} retry={retryAccess} />
      ) : (
        !accessible && <ActivityIndicator accessibilityLabel="Checking lesson access" />
      )}
      {/* Hide access-dependent content without unmounting drafts or uncertain writes. */}
      <LessonPlaybackAccess.Provider value={accessible}>
        <View
          testID="lesson-access-content"
          style={{ display: accessible ? "flex" : "none", gap: 24 }}
          pointerEvents={accessible ? "auto" : "none"}
          accessibilityElementsHidden={!accessible}
          importantForAccessibility={accessible ? "auto" : "no-hide-descendants"}
        >
          <Pressable accessibilityRole="button" onPress={back}>
            <Copy kind="title">{course.title}</Copy>
          </Pressable>
          {current.manifest && (
            <ThemeModeContext.Provider value="dark">
              <View testID="lesson-player" style={{ backgroundColor: "#000000" }}>
                <Player
                  key={current.manifest}
                  manifest={current.manifest}
                  portrait={false}
                  lesson
                  onPlay={() => {}}
                  onEnd={() => {}}
                  onTime={setSeconds}
                  seekTo={seekTo}
                  onFail={() => setFailed(true)}
                  onFlip={() => {}}
                  flipReady={false}
                />
              </View>
            </ThemeModeContext.Provider>
          )}
          {failed && <Action label="Retry playback" onPress={retryAccess} />}
          {base &&
            (content.error ? (
              <ToolError
                error={content.error}
                retry={content.retry}
                label="Reload lesson content"
              />
            ) : !content.data ? (
              <ActivityIndicator accessibilityLabel="Loading lesson content" />
            ) : (
              <>
                {!!content.data.article && <Copy>{content.data.article}</Copy>}
                {["document", "slides", "file", "download", "infographic"].includes(
                  data.lesson.type,
                ) && (
                  <LessonFileView
                    api={api}
                    path={`${base}/file`}
                    title={current.lesson.title}
                    imageOnly={data.lesson.type === "infographic"}
                  />
                )}
                {data.lesson.type === "quiz" &&
                  (content.data.assessment ? (
                    <ThemeModeContext.Provider value="dark">
                      <View style={{ backgroundColor: "#0B0D0C", padding: 16 }}>
                        <LessonQuiz
                          key={content.data.assessment.revision}
                          api={api}
                          base={base}
                          courseId={courseId}
                          assessment={content.data.assessment}
                          onCompleted={() => void refreshProgress()}
                        />
                      </View>
                    </ThemeModeContext.Provider>
                  ) : (
                    <ToolError error={new AppError("UNAVAILABLE")} />
                  ))}
              </>
            ))}
          <View style={{ gap: 8 }}>
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: course.enrollment.percent }}
              style={{ height: 4, backgroundColor: colors.raised }}
            >
              <View
                style={{
                  width: `${course.enrollment.percent}%`,
                  height: 4,
                  backgroundColor: colors.accent,
                }}
              />
            </View>
            <Copy kind="small" muted>{`${Math.round(course.enrollment.percent)}%`}</Copy>
          </View>
          <Copy kind="h3">{current.lesson.title}</Copy>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Action
              label="Previous"
              small
              raised
              disabled={index <= 0 || pending}
              onPress={() => onLesson(lessons[index - 1].id)}
            />
            {data.lesson.type !== "quiz" && (
              <Action
                label={lesson?.completed ? "Completed" : "Mark complete"}
                small
                disabled={pending || Boolean(error) || !!lesson?.completed || !base}
                onPress={() => void markComplete()}
              />
            )}
            <Action
              label="Next"
              small
              secondary
              disabled={index < 0 || index >= lessons.length - 1 || pending}
              onPress={() => onLesson(lessons[index + 1].id)}
            />
          </View>
          {!!error && <Failure error={error} retry={retryAccess} />}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 24 }}
            accessibilityRole="tablist"
          >
            {tabs.map((name) => (
              <Pressable
                key={name}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === name }}
                onPress={() => {
                  setTab(name);
                  setVisited((previous) =>
                    previous.includes(name) ? previous : [...previous, name],
                  );
                }}
                style={{
                  paddingBottom: 16,
                  borderBottomWidth: 1,
                  borderColor: tab === name ? colors.accent : colors.border,
                }}
              >
                <Copy kind="nav">{name}</Copy>
              </Pressable>
            ))}
          </ScrollView>
          {/* Keep visited tools mounted so a tab switch cannot discard an uncertain write. */}
          <View style={{ display: tab === "Content" ? "flex" : "none" }}>
            <CourseContent course={course} current={lessonId} onLesson={onLesson} />
          </View>
          {visited.includes("Overview") && (
            <View style={{ display: tab === "Overview" ? "flex" : "none", gap: 16 }}>
              {!!current.lesson.description && <Copy muted>{current.lesson.description}</Copy>}
              {current.manifest &&
                content.data?.chapters.map((chapter) => (
                  <Pressable
                    key={chapter.id}
                    accessibilityRole="button"
                    onPress={() => seek(chapter.seconds)}
                    style={{ flexDirection: "row", gap: 14 }}
                  >
                    <Copy kind="small" style={{ color: colors.accent }}>
                      {timeLabel(chapter.seconds)}
                    </Copy>
                    <Copy style={{ flex: 1 }}>{chapter.title}</Copy>
                  </Pressable>
                ))}
            </View>
          )}
          {base && visited.includes("My notes") && (
            <View style={{ display: tab === "My notes" ? "flex" : "none" }}>
              <ThemeModeContext.Provider value="dark">
                <View style={{ backgroundColor: "#0B0D0C", padding: 16 }}>
                  <NotesPanel
                    api={api}
                    base={base}
                    seconds={seconds}
                    seek={seek}
                    video={!!current.manifest}
                  />
                </View>
              </ThemeModeContext.Provider>
            </View>
          )}
          {base && current.manifest && visited.includes("Transcript") && (
            <View style={{ display: tab === "Transcript" ? "flex" : "none" }}>
              <ThemeModeContext.Provider value="dark">
                <View style={{ backgroundColor: "#0B0D0C", padding: 16 }}>
                  <TranscriptPanel api={api} base={base} seconds={seconds} seek={seek} />
                </View>
              </ThemeModeContext.Provider>
            </View>
          )}
          {visited.includes("Resources") && content.data && (
            <View style={{ display: tab === "Resources" ? "flex" : "none" }}>
              <ThemeModeContext.Provider value="dark">
                <View style={{ backgroundColor: "#0B0D0C", padding: 16 }}>
                  <ResourcesPanel api={api} resources={content.data.resources} />
                </View>
              </ThemeModeContext.Provider>
            </View>
          )}
          {base && visited.includes("Q&A") && (
            <View style={{ display: tab === "Q&A" ? "flex" : "none" }}>
              <ThemeModeContext.Provider value="dark">
                <View style={{ backgroundColor: "#0B0D0C", padding: 16 }}>
                  <ForumPanel api={api} base={base} seconds={seconds} />
                </View>
              </ThemeModeContext.Provider>
            </View>
          )}
        </View>
      </LessonPlaybackAccess.Provider>
    </>
  );
}
