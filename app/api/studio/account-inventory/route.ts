import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { apiError } from "../../../../lib/server/request";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const checkedAt = new Date().toISOString();
  try {
    // This Site has a dedicated D1 database. Legacy device/history tables have
    // no organization column; scoped membership and Academy tables do.
    const counts = await getD1()
      .prepare(
        `
      SELECT
        (SELECT COUNT(*) FROM organization_memberships WHERE organization_id = ? AND status = 'active') AS organizationAccess,
        (SELECT COUNT(*) FROM organization_memberships WHERE organization_id = ? AND status = 'active' AND role IN ('owner', 'platform_owner')) AS owners,
        (SELECT COUNT(*) FROM channel_memberships WHERE organization_id = ? AND status = 'active') AS channelAccess,
        (SELECT COUNT(*) FROM channel_invitations WHERE organization_id = ? AND status = 'pending' AND expires_at > ?) AS pendingInvitations,
        (SELECT COUNT(*) FROM devices WHERE status = 'active' AND token_expires_at > ?) AS activeDevices,
        (SELECT COUNT(*) FROM device_authorizations WHERE status IN ('pending', 'approved') AND expires_at > ?) AS openDeviceApprovals,
        (SELECT COUNT(*) FROM playback_sessions WHERE revoked_at IS NULL AND expires_at > ?) AS activePlaybackSessions,
        (SELECT COUNT(*) FROM playback_progress) AS viewingHistory,
        (SELECT COUNT(*) FROM playback_progress_events) AS progressReceipts,
        (SELECT COUNT(*) FROM academy_enrollments WHERE organization_id = ?) AS enrollments,
        (SELECT COUNT(*) FROM academy_checkout_orders WHERE organization_id = ?) AS checkoutOrders
    `,
      )
      .bind(
        auth.organizationId,
        auth.organizationId,
        auth.organizationId,
        auth.organizationId,
        checkedAt,
        checkedAt,
        checkedAt,
        checkedAt,
        auth.organizationId,
        auth.organizationId,
      )
      .first<Record<string, number>>();
    if (!counts) throw new Error("Inventory unavailable");
    return Response.json(
      { checkedAt, counts },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.account-inventory.get", error, { request, status: 503 });
    return apiError(
      "ACCOUNT_INVENTORY_UNAVAILABLE",
      "Account access counts could not be loaded. Please try again.",
      503,
    );
  }
}
