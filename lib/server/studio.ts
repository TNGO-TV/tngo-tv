import { ownerIdentityAllowed } from "./customer-context";
import { getD1 } from "../../db";
import { apiError, actorUserId, requireActor, requireSameOrigin } from "./request";

type StudioOwnerResult =
  | { actor: string; organizationId: string; response: null }
  | { actor: null; organizationId: null; response: Response };

export async function requireStudioOwner(
  request: Request,
  options: { sameOrigin?: boolean } = {},
): Promise<StudioOwnerResult> {
  if (options.sameOrigin) {
    const originError = requireSameOrigin(request);
    if (originError) return { actor: null, organizationId: null, response: originError };
  }

  const auth = requireActor();
  if (auth.response) {
    return { actor: null, organizationId: null, response: auth.response };
  }

  if (!ownerIdentityAllowed(auth.actor, actorUserId(), request)) {
    return {
      actor: null,
      organizationId: null,
      response: apiError("STUDIO_OWNER_REQUIRED", "This account does not have owner access.", 403),
    };
  }
  const membership = await getD1()
    .prepare(
      `
      SELECT organization_id AS organizationId
      FROM organization_memberships
      WHERE organization_id = 'org_tngo' AND account_user_id = ?
        AND status = 'active' AND role IN ('owner', 'platform_owner')
      LIMIT 1
    `,
    )
    .bind(actorUserId())
    .first<{ organizationId: string }>();

  if (!membership) {
    return {
      actor: null,
      organizationId: null,
      response: apiError(
        "STUDIO_OWNER_REQUIRED",
        "Initialise TNGO Studio and use an owner account to manage media.",
        403,
      ),
    };
  }

  return { actor: auth.actor, organizationId: membership.organizationId, response: null };
}
