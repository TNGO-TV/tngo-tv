import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { accountScopeMatches } from "../../../../lib/server/account-scope";
import { readBoundedJson, brandStudioError } from "../../../../lib/server/brand-studio";
import { saveSocialProfile, SocialError } from "../../../../lib/server/social";
/** Reuses the existing public profile service; never accepts role or channel claims. */
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user) return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  if (!(await accountScopeMatches(request, user.accountUserId)))
    return apiError("ACCOUNT_CHANGED", "Reload your account.", 409);
  try {
    const input = await readBoundedJson<{ name?: unknown; bio?: unknown }>(request, 4096);
    const profile = await saveSocialProfile(request, { name: input.name, bio: input.bio });
    return Response.json({ profile }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    if (error instanceof SocialError)
      return apiError(error.code, "Profile update unavailable.", error.status);
    return brandStudioError(error);
  }
}
