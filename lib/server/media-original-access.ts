import { getD1 } from "../../db";
import { requireAcademyCourse } from "./academy-studio";
import { requireBrandStudio, brandChannelAccessById, BrandStudioInputError } from "./brand-studio";
import { apiError } from "./request";
import { findOriginal, type OriginalScope } from "./media-originals";
export async function originalScopeAccess(request: Request, kind: unknown, id: unknown) {
  if (typeof id !== "string" || id.length > 160 || !["course", "channel"].includes(String(kind)))
    return {
      scope: null,
      response: apiError("ORIGINAL_SCOPE_INVALID", "Select a media workspace.", 400),
    } as const;
  if (kind === "course") {
    const auth = await requireAcademyCourse(request, id, "brand_editor", {
      sameOrigin: request.method !== "GET",
    });
    if (auth.response) return { scope: null, response: auth.response } as const;
    if (auth.course.status !== "draft")
      return {
        scope: null,
        response: apiError(
          "ACADEMY_COURSE_LOCKED",
          "Original uploads require a draft course.",
          409,
        ),
      } as const;
    return {
      scope: {
        organizationId: auth.principal.organizationId,
        kind: "course",
        id,
        actor: auth.principal.actor,
      } satisfies OriginalScope,
      response: null,
    } as const;
  }
  const auth = await requireBrandStudio(request, { sameOrigin: request.method !== "GET" });
  if (auth.response) return { scope: null, response: auth.response } as const;
  if (!brandChannelAccessById(auth.principal, id, "brand_editor"))
    return {
      scope: null,
      response: apiError("ORIGINAL_NOT_FOUND", "This workspace is unavailable.", 404),
    } as const;
  return {
    scope: {
      organizationId: auth.principal.organizationId,
      kind: "channel",
      id,
      actor: auth.principal.actor,
    } satisfies OriginalScope,
    response: null,
  } as const;
}
export async function existingOriginalAccess(request: Request, id: string) {
  const row = /^original_[a-f0-9-]{36}$/.test(id)
    ? await getD1()
        .prepare(
          "SELECT scope_kind,scope_id FROM media_original_uploads WHERE id=? AND organization_id='org_tngo'",
        )
        .bind(id)
        .first<{ scope_kind: string; scope_id: string }>()
    : null;
  if (!row)
    return {
      scope: null,
      upload: null,
      response: apiError("ORIGINAL_NOT_FOUND", "This original upload is unavailable.", 404),
    } as const;
  const auth = await originalScopeAccess(request, row.scope_kind, row.scope_id);
  if (auth.response) return { scope: null, upload: null, response: auth.response } as const;
  const upload = await findOriginal(id, auth.scope);
  if (!upload)
    throw new BrandStudioInputError(
      "ORIGINAL_NOT_FOUND",
      "This original upload is unavailable.",
      404,
    );
  return { scope: auth.scope, upload, response: null } as const;
}
