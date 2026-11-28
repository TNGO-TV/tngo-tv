import { PAYWALL_ENFORCED } from "../domain/access";
import { getAccess } from "./access";

export async function visitorViewRequired() {
  return PAYWALL_ENFORCED && (await getAccess()).level === "visitor";
}
export async function visitorPlaybackResponse() {
  if (!(await visitorViewRequired())) return null;
  return Response.json(
    { error: "MEMBERSHIP_REQUIRED" },
    {
      status: 403,
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    },
  );
}
