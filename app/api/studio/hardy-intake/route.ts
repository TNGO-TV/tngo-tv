import {
  controlHardyIntake,
  getHardyIntakeOverview,
  prepareHardyIntake,
  type HardyIntakeAction,
} from "../../../../lib/server/hardy-drive-intake";
import { apiError } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";

const actions = new Set<HardyIntakeAction>([
  "prepare",
  "start",
  "advance",
  "pause",
  "resume",
  "retry",
]);

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  return Response.json(await getHardyIntakeOverview(auth.organizationId), {
    headers: { "cache-control": "no-store" },
  });
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  let payload: { action?: string; runId?: string };
  try {
    payload = (await request.json()) as { action?: string; runId?: string };
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const action = payload.action?.trim() as HardyIntakeAction;
  if (!actions.has(action))
    return apiError("INVALID_INTAKE_ACTION", "Select a supported intake action.");

  try {
    const run =
      action === "prepare"
        ? await prepareHardyIntake(auth.organizationId, auth.actor)
        : await controlHardyIntake(payload.runId?.trim() ?? "", action, auth.actor);
    return Response.json(
      { run, overview: await getHardyIntakeOverview(auth.organizationId) },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    const code = error instanceof Error ? error.message : "HARDY_INTAKE_FAILED";
    const status = code.endsWith("NOT_FOUND")
      ? 404
      : code.includes("TRANSITION") || code.includes("CONFLICT")
        ? 409
        : 400;
    return apiError(code, "The intake action could not be completed safely.", status);
  }
}
