import { logError } from "../../../../lib/server/log";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { brandStudioAccessForEmail } from "../../../../lib/server/brand-studio";
import { academyStudioAccessForIdentity } from "../../../../lib/server/academy-studio";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { apiError } from "../../../../lib/server/request";

export async function GET(request: Request) {
  const user = getCustomerContext()?.user;
  if (!user)
    return apiError("ACCOUNT_AUTHENTICATION_REQUIRED", "Sign in to view your account access.", 401);
  try {
    const [owner, brand, academy] = await Promise.all([
      requireStudioOwner(request),
      brandStudioAccessForEmail(user.email, user.accountUserId),
      academyStudioAccessForIdentity(user.email, user.accountUserId),
    ]);
    const workspaces: Array<{ label: string; href: string }> = [];
    if (!owner.response) workspaces.push({ label: "Studio & operations", href: "/studio" });
    if (brand) workspaces.push({ label: "Channel Studio", href: "/channel-studio" });
    if (academy) workspaces.push({ label: "Course Studio", href: "/course-studio" });
    return Response.json(
      {
        accountType: !owner.response
          ? "Platform owner"
          : academy
            ? "Instructor team member"
            : brand
              ? "Brand/channel team member"
              : "Viewer",
        workspaces,
        channels: (brand?.channels ?? []).map(({ name, role }) => ({ name, role })),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.account.permissions", error, { request, status: 503 });
    return apiError(
      "ACCOUNT_ACCESS_UNAVAILABLE",
      "Account permissions are temporarily unavailable.",
      503,
    );
  }
}
