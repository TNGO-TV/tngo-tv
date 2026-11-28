import { logError } from "./log";
import { readD1Resume, saveD1Resume } from "./academy-d1-resume";
import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { authorizeD1Lesson, academyFailure } from "./academy-d1";
import { authorizeD1Preview } from "./academy-d1-preview";
import {
  d1LessonContent,
  readD1LessonContent,
  submitD1Quiz,
  d1Annotations,
  saveD1Annotation,
  saveD1Progress,
  enrolD1Free,
} from "./academy-d1-learning";
import {
  requireAcademyLearner,
  academyLearnerError,
  readAcademyLearnerJson,
} from "./academy-learner";
import { requireSameOrigin } from "./request";
export type LessonRouteContext = { params: Promise<{ courseId: string; lessonId: string }> };
const json = (value: unknown) =>
  Response.json(value, { headers: { "cache-control": "private, no-store" } });
export async function d1EnrolRoute(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  // prettier-ignore
  const auth = await requireAcademyLearner(request,{sameOrigin:true});
  if (auth.response) return auth.response;
  try {
    return json(await enrolD1Free((await context.params).courseId, auth.principal.accountUserId));
  } catch (e) {
    const response = academyLearnerError(e);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.learner.request", e, { request, status: response.status });
    return response;
  }
}
export async function d1ProgressRoute(request: Request, courseId?: string) {
  // prettier-ignore
  const auth = await requireAcademyLearner(request,{sameOrigin:true});
  if (auth.response) return auth.response;
  try {
    const body = await readAcademyLearnerJson<{
      courseId?: string;
      lessonId: string;
      progressPercent?: number;
    }>(request, 4096);
    return json(
      await saveD1Progress(
        courseId ?? body.courseId ?? "",
        body.lessonId,
        auth.principal.accountUserId,
        body.progressPercent ?? 100,
      ),
    );
  } catch (e) {
    const response = academyLearnerError(e);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.learner.request", e, { request, status: response.status });
    return response;
  }
}
// Keep the origin guard in the form verified by the Academy route contract.
// prettier-ignore
export async function d1LessonRoute(
  request: Request,
  context: LessonRouteContext,
  kind: "content" | "notes" | "file" | "forum" | "view" | "resume",
  preview = false,
) {
  const write=request.method!=='GET';if(write){const denied=requireSameOrigin(request);if(denied)return denied;}
  try {
    const { courseId, lessonId } = await context.params;
    const auth = preview ? null : await requireAcademyLearner(request, { sameOrigin: write });
    if (auth?.response) return auth.response;
    const access = preview ? await authorizeD1Preview(request, courseId, lessonId) : null;
    if (access?.response) return access.response;
    const userId = auth?.principal?.accountUserId ?? "";
    const lesson = access?.raw ?? (await authorizeD1Lesson(courseId, lessonId, userId)).lesson;
    if (kind === "file") {
      if (lesson.h5p_enabled && !new URL(request.url).searchParams.has("resource"))
        return academyFailure("Use the reviewed interactive lesson.", 409);
      const resource = new URL(request.url).searchParams.get("resource");
      const file = resource
        ? await getD1()
            .prepare(
              "SELECT file_key,content_type,title FROM lesson_resources WHERE id=? AND lesson_id=?",
            )
            .bind(resource, lessonId)
            .first<{ file_key: string; content_type: string; title: string }>()
        : {
            file_key: lesson.file_key,
            content_type:
              lesson.kind === "download" ? "application/octet-stream" : "application/pdf",
            title: lesson.title,
          };
      if (!file?.file_key) return academyFailure();
      const object = await env.BUCKET.get(file.file_key);
      if (!object) return academyFailure();
      return new Response(object.body, {
        headers: {
          "content-type": file.content_type,
          "content-disposition": `${lesson.kind === "download" ? "attachment" : "inline"}; filename="lesson.${lesson.kind === "download" ? "bin" : "pdf"}"`,
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'; sandbox",
        },
      });
    }
    if (kind === "content") {
      if (write) {
        if (preview) return academyFailure("Enrol to save a quiz attempt.", 401);
        return json(
          await submitD1Quiz(
            courseId,
            lessonId,
            userId,
            await readAcademyLearnerJson(request, 32768),
          ),
        );
      }
      return json(
        preview
          ? await readD1LessonContent(lessonId, lesson.body, courseId, true)
          : await d1LessonContent(courseId, lessonId, userId),
      );
    }
    if (kind === "notes")
      return json({
        notes: write
          ? await saveD1Annotation(
              userId,
              lessonId,
              await readAcademyLearnerJson<Record<string, unknown>>(request, 16000),
            )
          : await d1Annotations(userId, lessonId),
      });
    if (kind === "resume")
      return json({
        resume: write
          ? await saveD1Resume(
              courseId,
              lessonId,
              userId,
              await readAcademyLearnerJson(request, 4096),
            )
          : await readD1Resume(courseId, lessonId, userId),
      });
    if (kind === "forum") return json({ available: false, posts: [] });
    if (kind === "view" && write) {
      const body = await readAcademyLearnerJson<{ id: string }>(request, 1024);
      if (typeof body.id !== "string" || !/^[a-f0-9-]{36}$/i.test(body.id))
        return academyFailure("Invalid view.", 400);
      await getD1()
        .prepare(
          "INSERT OR IGNORE INTO academy_lesson_views(id,lesson_id,course_id,kind) VALUES(?,?,?,?)",
        )
        .bind(
          body.id,
          lessonId,
          courseId,
          lesson.is_intro ? "intro" : preview ? "free_lesson" : "enrolled",
        )
        .run();
    }

    return json({ ok: true });
  } catch (e) {
    const response = academyLearnerError(e);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.learner.request", e, { request, status: response.status });
    return response;
  }
}
