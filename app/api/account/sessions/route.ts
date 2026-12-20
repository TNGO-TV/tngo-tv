import { handleAccountSessions } from "../../../../lib/server/trigger-account-sessions";
export async function GET(request: Request) {
  return handleAccountSessions(request);
}
