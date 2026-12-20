import { ownerIdentityAllowed } from "../../lib/server/customer-context";
import "./studio.css";
import { StudioNavigation } from "./studio-navigation";
import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { getD1 } from "../../db";
import { requireCustomerUser } from "../customer-auth";

export const dynamic = "force-dynamic";
/** Studio pages without a title of their own share this one. */
export const metadata = {
  title: "TNGO Studio | TNGO TV",
  robots: { index: false, follow: false },
};

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const user = await requireCustomerUser("/studio");
  if (!ownerIdentityAllowed(user.email, user.accountUserId)) notFound();
  const membership = await getD1()
    .prepare(
      `
      SELECT 1 AS allowed
      FROM organization_memberships
      WHERE organization_id = 'org_tngo' AND account_user_id = ?
        AND status = 'active' AND role IN ('owner', 'platform_owner')
      LIMIT 1
    `,
    )
    .bind(user.accountUserId)
    .first<{ allowed: number }>();

  if (!membership) {
    const ownerCount = await getD1()
      .prepare(
        `
        SELECT COUNT(*) AS count
        FROM organization_memberships
        WHERE organization_id = 'org_tngo'
          AND status = 'active' AND role IN ('owner', 'platform_owner')
      `,
      )
      .first<{ count: number }>();
    const bootstrapOwner =
      (
        env as typeof env & { TNGO_BOOTSTRAP_OWNER_ACCOUNT_ID?: string }
      ).TNGO_BOOTSTRAP_OWNER_ACCOUNT_ID?.trim() ?? "";
    const canBootstrap =
      Number(ownerCount?.count ?? 0) === 0 &&
      Boolean(bootstrapOwner) &&
      user.accountUserId === bootstrapOwner;
    if (!canBootstrap) notFound();
  }
  return (
    <div className="operationsStudio tv-surface-light">
      <StudioNavigation />
      <div className="operationsStudioContent">{children}</div>
    </div>
  );
}
