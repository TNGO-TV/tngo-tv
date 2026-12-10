import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { requireSameOrigin } from "../../../../../lib/server/request";
import { logError } from "../../../../../lib/server/log";
import {
  attachBrandPackMedia,
  BrandPackError,
  verifyPackUploadToken,
} from "../../../../../lib/server/brand-onboarding-packs";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const denied = requireSameOrigin(request);
    if (denied) return denied;
    const { id } = await params;
    const slot = new URL(request.url).searchParams.get("slot");
    if (slot !== "banner" && slot !== "logo" && slot !== "mark") {
      return Response.json({ error: "INVALID_SLOT" }, { status: 400 });
    }
    const token = request.headers.get("x-tngo-pack-token") ?? "";
    const secret =
      ((env as unknown as Record<string, string | undefined>).BRAND_PACK_SIGNING_SECRET ??
        (env as unknown as Record<string, string | undefined>).CLERK_SECRET_KEY) ||
      "tngo-brand-pack-v1";
    const ok = await verifyPackUploadToken(id, token, secret);
    if (!ok) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });

    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 8 * 1024 * 1024) {
      return Response.json({ error: "IMAGE_TOO_LARGE" }, { status: 413 });
    }
    const buf = new Uint8Array(await request.arrayBuffer());
    const result = await attachBrandPackMedia(
      id,
      slot,
      buf,
      env.BUCKET,
      getD1().withSession("first-primary"),
    );
    return Response.json(result, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof BrandPackError) {
      return Response.json({ error: error.code }, { status: error.status });
    }
    logError("brands.pack.media", error, { request, status: 500 });
    return Response.json({ error: "UPLOAD_UNAVAILABLE" }, { status: 500 });
  }
}
