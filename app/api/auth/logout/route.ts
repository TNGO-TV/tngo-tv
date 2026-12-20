import { env } from "cloudflare:workers";
import {
  handleTriggerAuth,
  type TriggerWebEnvironment,
} from "../../../../lib/server/trigger-web-auth";
export async function POST(request: Request) {
  return handleTriggerAuth(request, env as TriggerWebEnvironment);
}
