import { requireSameOrigin } from "../../../../../lib/server/request";
import { receiveStudioHandoff } from "../../../../../lib/server/studio-handoff";

export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  return receiveStudioHandoff(request);
}
