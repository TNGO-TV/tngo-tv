import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Action, Copy, Picture, Rail, Tile } from "./foundations.tsx";
import { useThemeColors, ThemeModeContext } from "./theme.ts";
import { AppError } from "./contracts.ts";
import { usePublicResource } from "./public-resource.ts";
import { PublicStatus } from "./calendar-screens.tsx";
import { useResource } from "./screen-data.ts";
import {
  coursePrice,
  loadPreview,
  loadPreviewContent,
  loadPublicCourse,
  nextOwnedLesson,
  parseLibrary,
  type LibraryCourse,
  type PublicCourse,
  type PublicLesson,
} from "./academy-read.ts";
import { object, type Course } from "./site-data.ts";
import type { createTransport } from "./transport.ts";
import { LessonFileView } from "./lesson-files.tsx";
import { LessonQuiz } from "./lesson-quiz.tsx";
import { ResourcesPanel, ToolError } from "./lesson-panels.tsx";
import { Player } from "./player.tsx";

type Api = ReturnType<typeof createTransport>;
function EnrolledCard({
  api,
  course,
  width,
  onCourse,
  onLesson,
}: {
  api: Api;
  course: LibraryCourse;
  width: number;
  onCourse: () => void;
  onLesson: (lessonId: string) => void;
}) {
  const colors = useThemeColors();
  const [pending, setPending] = useState(false),
    [error, setError] = useState<unknown>();
  const controller = useRef<AbortController | null>(null),
    busy = useRef(false);
  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current?.abort();
  }, []);
  const resume = async () => {
    if (busy.current || !controller.current) return;
    busy.current = true;
    setPending(true);
    setError(undefined);
    try {
      const id = await nextOwnedLesson(api, course.id, controller.current.signal);
      if (!controller.current.signal.aborted) {
        if (id) onLesson(id);
        else onCourse();
      }
    } catch (reason) {
      if (!controller.current.signal.aborted) setError(reason);
    } finally {
      busy.current = false;
      if (!controller.current.signal.aborted) setPending(false);
    }
  };
  const facts = [
    course.level,
    course.lessonCount > 0 ? `${course.lessonCount} lessons` : "",
    course.minutes ? `${course.minutes} min` : "",
  ].filter(Boolean);
  return (
    <View style={{ width, gap: 16 }}>
      <Tile
        title={course.title}
        label={course.instructor}
        uri={course.cover}
        width={width}
        mode="light"
        onPress={onCourse}
      />
      {!!facts.length && (
        <Copy kind="small" mode="light" muted>
          {facts.join(" · ")}
        </Copy>
      )}
      <Copy kind="small" mode="light" muted>{`${Math.round(course.percent)}%`}</Copy>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: course.percent }}
        style={{ height: 4, backgroundColor: colors.border }}
      >
        <View style={{ height: 4, width: `${course.percent}%`, backgroundColor: colors.accent }} />
      </View>
      <Action label="Resume" mode="light" disabled={pending} onPress={() => void resume()} />
      {!!error && <PublicStatus resource={{ error, retry: () => void resume() }} />}
    </View>
  );
}
export function MyLearningScreen({
  api,
  width,
  onCourse,
  onLesson,
  signIn,
  footer,
}: {
  api: Api;
  width: number;
  onCourse: (id: string, slug: string) => void;
  onLesson: (courseId: string, slug: string, lessonId: string) => void;
  signIn: () => void;
  footer: React.ReactNode;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) => api.request("/api/academy/learner/courses", parseLibrary, { signal }),
      [api],
    ),
  );
  return (
    <View
      style={{ paddingHorizontal: 20, paddingVertical: 48, gap: 32 }}
      testID="my-learning-screen"
    >
      <Copy kind="h2" mode="light">
        My Academy
      </Copy>
      <PublicStatus resource={resource} />
      {resource.error instanceof AppError && resource.error.code === "AUTH_REQUIRED" && (
        <Action label="Sign in" mode="light" onPress={signIn} />
      )}
      <Rail
        title="My courses"
        mode="light"
        items={resource.data ?? []}
        width={width}
        render={(item) => {
          const course = item as LibraryCourse;
          return (
            <EnrolledCard
              api={api}
              course={course}
              width={width}
              onCourse={() => onCourse(course.id, course.slug)}
              onLesson={(id) => onLesson(course.id, course.slug, id)}
            />
          );
        }}
      />
      {footer}
    </View>
  );
}
function PublicOutline({
  course,
  preview,
}: {
  course: PublicCourse;
  preview: (lesson: PublicLesson) => void;
}) {
  const colors = useThemeColors();
  const [closed, setClosed] = useState(
    () => new Set(course.modules.slice(1).map((module) => module.id)),
  );
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Copy kind="h2" mode="light">
          Course content
        </Copy>
        <Pressable accessibilityRole="button" onPress={() => setClosed(new Set())}>
          <Copy kind="small" mode="light">
            Expand all
          </Copy>
        </Pressable>
      </View>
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
              style={{ padding: 16, backgroundColor: colors.panel }}
            >
              <Copy kind="title" mode="light">
                {module.title}
              </Copy>
            </Pressable>
            {!closed.has(module.id) &&
              module.lessons.map((lesson) => (
                <Pressable
                  key={lesson.id}
                  accessibilityRole="button"
                  disabled={!lesson.preview}
                  accessibilityState={{ disabled: !lesson.preview }}
                  onPress={() => preview(lesson)}
                  style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}
                >
                  <Copy kind="small" mode="light">
                    {lesson.title}
                  </Copy>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                    {lesson.preview && (
                      <Copy kind="small" mode="light">
                        Free
                      </Copy>
                    )}
                    {!!lesson.durationMs && (
                      <Copy
                        kind="small"
                        mode="light"
                        muted
                      >{`${Math.ceil(lesson.durationMs / 60000)} min`}</Copy>
                    )}
                  </View>
                </Pressable>
              ))}
          </View>
        ))}
    </View>
  );
}
/** The catalogue omits coverUrl; read the published detail instead of guessing from its slug. */
export function CatalogueCourseTile({
  api,
  course,
  width,
  onPress,
  label,
}: {
  api: Api;
  course: Course;
  width: number;
  onPress: () => void;
  label?: string;
}) {
  const resource = usePublicResource(
    useCallback((signal) => loadPublicCourse(api, course.id, signal), [api, course.id]),
  );
  return (
    <Tile
      title={course.title}
      label={label}
      uri={resource.data?.cover ?? null}
      mode="light"
      width={width}
      onPress={onPress}
    />
  );
}
export function PublicCourseScreen({
  api,
  id,
  width,
  signedIn,
  signIn,
  preview,
  learn,
  website,
  footer,
}: {
  api: Api;
  id: string;
  width: number;
  signedIn: boolean;
  signIn: () => void;
  preview: (lessonId: string, slug: string) => void;
  learn: () => void;
  onCourse: (id: string, slug: string) => void;
  website: (slug: string) => void;
  footer: React.ReactNode;
}) {
  const colors = useThemeColors();
  const resource = usePublicResource(
    useCallback((signal) => loadPublicCourse(api, id, signal), [api, id]),
  );
  const course = resource.data;
  const select = (lesson: PublicLesson) => {
    if (!lesson.intro && lesson.requiresSignIn && !signedIn) signIn();
    else if (course) preview(lesson.id, course.slug);
  };
  const lessons = course?.modules.flatMap((module) => module.lessons) ?? [],
    intro = lessons.find((lesson) => lesson.intro && lesson.preview && lesson.type === "video"),
    first = lessons.find((lesson) => !lesson.intro);
  const [openFaq, setOpenFaq] = useState<Set<number>>(new Set());
  const price = course ? coursePrice(course) : null;
  return (
    <View testID="public-course-screen">
      {(resource.error || !course) && (
        <View style={{ padding: 20 }}>
          <PublicStatus resource={resource} />
        </View>
      )}
      {course && (
        <>
          <View
            style={{
              paddingHorizontal: 20,
              paddingVertical: 28,
              gap: 16,
              backgroundColor: colors.page,
            }}
          >
            <Copy kind="small" muted>
              {["Academy", course.channel, course.title].filter(Boolean).join(" › ")}
            </Copy>
            <Copy kind="h2">{course.title}</Copy>
            {!!course.summary && <Copy muted>{course.summary}</Copy>}
            {!!course.instructor && <Copy kind="small">{course.instructor}</Copy>}
            {!!course.level && (
              <Copy kind="small" muted>
                {course.level}
              </Copy>
            )}
          </View>
          <View style={{ paddingHorizontal: 20, paddingBottom: 48, gap: 24 }}>
            <View
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 0,
                backgroundColor: colors.panel,
                overflow: "hidden",
                paddingBottom: 24,
                gap: 16,
              }}
            >
              <Picture uri={course.cover} ratio={16 / 9} width={width - 2} alt={course.title} />
              <View style={{ paddingHorizontal: 24, gap: 14 }}>
                {intro && (
                  <Action label="Watch intro · free" mode="light" onPress={() => select(intro)} />
                )}
                {first?.preview && (
                  <Action
                    label="Watch lesson 1 free"
                    mode="light"
                    secondary
                    onPress={() => select(first)}
                  />
                )}
                <Action
                  label="My Academy"
                  mode="light"
                  secondary
                  onPress={signedIn ? learn : signIn}
                />
                {Platform.OS !== "ios" && !!price && (
                  <Copy kind="h3" mode="light">
                    {price}
                  </Copy>
                )}
                {Platform.OS !== "ios" && (
                  <Action
                    label={course.accessModel === "free" ? "Add to My learning" : "Buy course"}
                    mode="light"
                    onPress={() => website(course.slug)}
                  />
                )}
                {(course.lessonCount > 0 || !!course.minutes) && (
                  <>
                    <Copy kind="title" mode="light">
                      This course includes
                    </Copy>
                    {course.lessonCount > 0 && (
                      <Copy kind="small" mode="light">{`${course.lessonCount} lessons`}</Copy>
                    )}
                    {!!course.minutes && (
                      <Copy kind="small" mode="light">{`${course.minutes} min`}</Copy>
                    )}
                  </>
                )}
              </View>
            </View>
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
                    padding: 16,
                    paddingVertical: 24,
                    gap: 16,
                  }}
                >
                  {course.outcomes.map((outcome, index) => (
                    <Copy key={index} mode="light">
                      {outcome}
                    </Copy>
                  ))}
                </View>
              </View>
            )}
            {course.modules.some((module) => module.lessons.length) && (
              <PublicOutline course={course} preview={select} />
            )}
            {[
              [
                "Requirements",
                [course.requirements, course.essentials, course.recommendedTools]
                  .filter(Boolean)
                  .join("\n\n"),
              ],
              ["Description", course.description],
            ]
              .filter(([, body]) => body)
              .map(([title, body]) => (
                <View key={title} style={{ gap: 20 }}>
                  <Copy kind="h2" mode="light">
                    {title}
                  </Copy>
                  <Copy mode="light">{body}</Copy>
                </View>
              ))}
            {!!course.instructor && (
              <View style={{ gap: 20 }}>
                <Copy kind="h2" mode="light">
                  Instructor
                </Copy>
                <Copy kind="title" mode="light">
                  {course.instructor}
                </Copy>
              </View>
            )}
            {course.reviews.length > 0 && (
              <View style={{ gap: 20 }}>
                <Copy kind="h2" mode="light">
                  Reviews
                </Copy>
                {course.reviews.map((review, index) => (
                  <View
                    key={review.id || index}
                    style={{
                      backgroundColor: colors.panel,
                      padding: 18,
                      borderRadius: 0,
                      gap: 8,
                    }}
                  >
                    {!!review.author && (
                      <Copy kind="title" mode="light">
                        {review.author}
                      </Copy>
                    )}
                    <Copy kind="small" mode="light">{`${review.rating} / 5`}</Copy>
                    {!!review.feedback && <Copy mode="light">{review.feedback}</Copy>}
                  </View>
                ))}
              </View>
            )}
            {course.faq.length > 0 && (
              <View style={{ gap: 20 }}>
                <Copy kind="h2" mode="light">
                  FAQ
                </Copy>
                {course.faq.map((item, index) => (
                  <View key={index} style={{ gap: 12 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: openFaq.has(index) }}
                      onPress={() =>
                        setOpenFaq((previous) => {
                          const next = new Set(previous);
                          if (next.has(index)) next.delete(index);
                          else next.add(index);
                          return next;
                        })
                      }
                    >
                      <Copy kind="title" mode="light">
                        {item.question}
                      </Copy>
                    </Pressable>
                    {openFaq.has(index) && <Copy mode="light">{item.answer}</Copy>}
                  </View>
                ))}
              </View>
            )}
            {footer}
          </View>
        </>
      )}
    </View>
  );
}
export function PreviewScreen({
  api,
  courseId,
  lessonId,
  back,
  signIn,
}: {
  api: Api;
  courseId: string;
  lessonId: string;
  back: () => void;
  signIn: () => void;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) => loadPreview(api, courseId, lessonId, signal),
      [api, courseId, lessonId],
    ),
  );
  return (
    <View style={{ padding: 20, gap: 24 }} testID="lesson-preview-screen">
      <Pressable accessibilityRole="button" onPress={back}>
        <Copy kind="nav">{resource.data?.course.title ?? "Academy"}</Copy>
      </Pressable>
      {resource.error ? (
        <>
          <ToolError error={resource.error} retry={resource.retry} />
          {resource.error instanceof AppError && resource.error.code === "AUTH_REQUIRED" && (
            <Action label="Sign in" onPress={signIn} />
          )}
        </>
      ) : !resource.data ? (
        <ActivityIndicator accessibilityLabel="Loading preview" />
      ) : (
        <PreviewBody api={api} data={resource.data} reload={resource.retry} />
      )}
    </View>
  );
}
function PreviewBody({
  api,
  data,
  reload,
}: {
  api: Api;
  data: Awaited<ReturnType<typeof loadPreview>>;
  reload: () => void;
}) {
  const content = useResource(
    useCallback(
      (signal) => loadPreviewContent(api, data.course.id, data.lesson.id, signal),
      [api, data.course.id, data.lesson.id],
    ),
  );
  const [failed, setFailed] = useState(false),
    [viewError, setViewError] = useState<unknown>();
  const recorded = useRef(false),
    controller = useRef<AbortController | null>(null);
  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current?.abort();
  }, []);
  const recordView = () => {
    if (recorded.current || !controller.current) return;
    recorded.current = true;
    const id = randomUUID(),
      signal = controller.current.signal;
    void api
      .request(
        `${data.base}/view`,
        (value) => {
          if (object(value).ok !== true) throw new AppError("INVALID_RESPONSE");
          return true;
        },
        { body: { id }, idempotencyKey: id, signal, auth: "optional" },
      )
      .catch((error) => {
        if (!signal.aborted) setViewError(error);
      });
  };
  return (
    <>
      <Copy kind="h3">{data.lesson.title}</Copy>
      {data.manifest && (
        <ThemeModeContext.Provider value="dark">
          <View style={{ backgroundColor: "#000000" }}>
            <Player
              manifest={data.manifest}
              portrait={false}
              lesson
              onPlay={recordView}
              onEnd={() => {}}
              onFail={() => setFailed(true)}
              onFlip={() => {}}
              flipReady={false}
            />
          </View>
        </ThemeModeContext.Provider>
      )}
      {failed && <Action label="Retry playback" onPress={reload} />}
      {!!viewError && <ToolError error={viewError} />}
      {content.error ? (
        <ToolError error={content.error} retry={content.retry} />
      ) : !content.data ? (
        <ActivityIndicator accessibilityLabel="Loading preview content" />
      ) : (
        <>
          {!!content.data.article && <Copy>{content.data.article}</Copy>}
          {["document", "slides", "infographic", "file", "download"].includes(data.lesson.type) && (
            <LessonFileView
              api={api}
              path={`${data.base}/file`}
              title={data.lesson.title}
              imageOnly={data.lesson.type === "infographic"}
            />
          )}
          {data.lesson.type === "quiz" &&
            (content.data.assessment ? (
              <ThemeModeContext.Provider value="dark">
                <View style={{ backgroundColor: "#0B0D0C", padding: 16 }}>
                  <LessonQuiz
                    api={api}
                    base={data.base}
                    courseId={data.course.id}
                    assessment={content.data.assessment}
                    preview
                    onCompleted={() => {}}
                  />
                </View>
              </ThemeModeContext.Provider>
            ) : (
              <ToolError error={new AppError("UNAVAILABLE")} />
            ))}
          {content.data.resources.length > 0 && (
            <View style={{ gap: 16 }}>
              <Copy kind="title">Resources</Copy>
              <ThemeModeContext.Provider value="dark">
                <View style={{ backgroundColor: "#0B0D0C", padding: 16 }}>
                  <ResourcesPanel api={api} resources={content.data.resources} />
                </View>
              </ThemeModeContext.Provider>
            </View>
          )}
        </>
      )}
    </>
  );
}
