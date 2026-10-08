import { attachAcademyOdooCourse, getAcademyOdooAttachment } from "../../../../../../lib/server/academy-odoo-links";
import { AcademyStudioInputError, academyStudioError, readAcademyStudioJson, requireAcademyOwner } from "../../../../../../lib/server/academy-studio";

type Context = { params: Promise<{ courseId: string }> };

export async function GET(request: Request, context: Context) { return handle(request, context, false); }
export async function PUT(request: Request, context: Context) { return handle(request, context, true); }

async function handle(request: Request, context: Context, attach: boolean) {
  const auth = await requireAcademyOwner(request, { sameOrigin: attach });
  if (auth.response) return auth.response;
  try {
    const { courseId } = await context.params;
    if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/.test(courseId)) {
      throw new AcademyStudioInputError("ACADEMY_COURSE_NOT_FOUND", "This course is not available.", 404);
    }
    const result = attach
      ? await attachAcademyOdooCourse(auth, courseId, await readAcademyStudioJson<unknown>(request, 4096))
      : await getAcademyOdooAttachment(auth, courseId);
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyStudioError(error); }
}
