import { PAYWALL_ENFORCED } from "../domain/access";
import { getAccess } from "./access";

export async function visitorViewRequired(request: Request) {
  return PAYWALL_ENFORCED && (await getAccess(request)).level === "visitor";
}
export async function visitorPlaybackResponse(request: Request) {
  if (!(await visitorViewRequired(request))) return null;
  return Response.json(
    { error: "MEMBERSHIP_REQUIRED" },
    {
      status: 403,
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    },
  );
}
