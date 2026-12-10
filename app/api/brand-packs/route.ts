import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { requireSameOrigin } from "../../../lib/server/request";
import { JsonBodyError, readJsonBody } from "../../../lib/server/json-body";
import { logError } from "../../../lib/server/log";
import {
  BrandPackError,
  createBrandOnboardingPack,
} from "../../../lib/server/brand-onboarding-packs";

export async function POST(request: Request) {
  try {
    const denied = requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJsonBody(request, 65536);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
    }
    const secret =
      ((env as unknown as Record<string, string | undefined>).BRAND_PACK_SIGNING_SECRET ??
        (env as unknown as Record<string, string | undefined>).CLERK_SECRET_KEY) ||
      "tngo-brand-pack-v1";
    const result = await createBrandOnboardingPack(
      body as Record<string, unknown>,
      getD1().withSession("first-primary"),
      secret,
    );
    return Response.json(result, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof BrandPackError) {
      return Response.json({ error: error.code }, { status: error.status });
    }
    if (error instanceof JsonBodyError) {
      return Response.json(
        { error: error.code },
        { status: error.code === "PAYLOAD_TOO_LARGE" ? 413 : 400 },
      );
    }
    logError("brands.pack.create", error, { request, status: 500 });
    return Response.json({ error: "BRAND_PACK_UNAVAILABLE" }, { status: 500 });
  }
}
