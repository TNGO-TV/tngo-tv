import type { Metadata } from "next";
import React from "react";
import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { getD1 } from "../../../db";
import { ownerIdentityAllowed } from "../../../lib/server/customer-context";
import { shopCatalogue } from "../../../lib/server/shop";
import { requireCustomerUser } from "../../customer-auth";
import { ShopShell } from "../shop-shell";
import { ShopCmsShell } from "./shop-cms-shell";

export const metadata: Metadata = {
  title: "TNGO Store CMS | shop.tngo.tv",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ShopCmsPage() {
  const user = await requireCustomerUser("/shop/cms");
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

  const { products } = await shopCatalogue().catch(() => ({ products: [] }));
  return (
    <ShopShell studio>
      <ShopCmsShell products={products} />
    </ShopShell>
  );
}
