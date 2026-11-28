import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
} from "../../../../lib/server/academy-studio";
import { consumeAcademyLimit } from "../../../../lib/server/academy-upload-limits";
import { saveAcademyBanner } from "../../../../lib/server/academy-banners";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    const rows = await getD1()
      .prepare("SELECT * FROM academy_banners WHERE organization_id='org_tngo' ORDER BY slot")
      .all();
    return Response.json(
      { banners: rows.results },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = academyStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("academy.academy-banners.get", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    await consumeAcademyLimit(`banner:${auth.actor}`, 20, 60);
    const input = await readAcademyStudioJson<unknown>(request);
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new AcademyStudioInputError(
        "BANNER_INPUT_INVALID",
        "Send a JSON object with the banner details.",
        400,
      );
    }
    return Response.json(
      { banner: await saveAcademyBanner(input as Record<string, unknown>, auth.actor) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = academyStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("academy.academy-banners.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
