import { env } from "cloudflare:workers";
import { verifyCsrfToken, type CsrfEnvironment } from "../../../../lib/server/csrf";
import {
  handleTriggerAuth,
  type TriggerWebEnvironment,
} from "../../../../lib/server/trigger-web-auth";
export async function POST(request: Request) {
  const csrf = request.headers.get("x-tngo-csrf");
  if (csrf !== null && !(await verifyCsrfToken(csrf, env as CsrfEnvironment))) {
    return Response.json(
      { error: "CSRF_INVALID", message: "Reload the page and try again." },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  }
  return handleTriggerAuth(request, env as TriggerWebEnvironment);
}
