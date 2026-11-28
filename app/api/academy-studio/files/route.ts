import { logError } from "../../../../lib/server/log";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { studioScope } from "../../../../lib/server/academy-d1-studio";
import {
  requireAcademyStudio,
  academyStudioError,
  AcademyStudioInputError,
} from "../../../../lib/server/academy-studio";
export async function POST(request: Request) {
  const auth = await requireAcademyStudio(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const courseId = new URL(request.url).searchParams.get("course") ?? "";
    await studioScope(auth.principal, courseId);
    if (Number(request.headers.get("content-length")) > 26_000_000)
      throw new AcademyStudioInputError("UPLOAD_SIZE", "File limit is 25 MB.", 413);
    const data = await request.formData(),
      file = data.get("file"),
      lessonId = data.get("lessonId");
    if (
      !(file instanceof File) ||
      typeof lessonId !== "string" ||
      file.size === 0 ||
      file.size > 25_000_000
    )
      throw new AcademyStudioInputError("UPLOAD_INVALID", "Choose a file under 25 MB.", 400);
    const lesson = await getD1()
      .prepare(
        "SELECT id,kind FROM lessons WHERE id=? AND course_id=? AND kind IN ('slides','document','download')",
      )
      .bind(lessonId, courseId)
      .first<{ id: string; kind: string }>();
    if (!lesson) throw new AcademyStudioInputError("FORBIDDEN", "Lesson access required.", 403);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    const pdf = file.type === "application/pdf" && header === "%PDF-";
    const zip = file.type === "application/zip" && bytes[0] === 80 && bytes[1] === 75;
    const plain = file.type === "text/plain" && !bytes.includes(0);
    if (lesson.kind === "download" ? !pdf && !zip && !plain : !pdf)
      throw new AcademyStudioInputError(
        "UPLOAD_TYPE",
        "Use PDF, text or ZIP for downloads; PDF for documents.",
        400,
      );
    const key = `academy/${auth.principal.organizationId}/${courseId}/${lessonId}/${crypto.randomUUID()}.${pdf ? "pdf" : zip ? "zip" : "txt"}`;
    await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: file.type } });
    await getD1()
      .prepare(
        "UPDATE lessons SET file_key=?,status='ready',version=version+1 WHERE id=? AND course_id=?",
      )
      .bind(key, lessonId, courseId)
      .run();
    return Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    const failureResponse = academyStudioError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.files.post", e, { request, status: failureResponse.status });
    return failureResponse;
  }
}
