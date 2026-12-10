import { getD1 } from "../../../../db";
import { getCustomerUser } from "../../../customer-auth";
import {
  SHOP_LOYALTY_POINTS_PER_DOLLAR,
  SHOP_MEMBER_DISCOUNT_PERCENT,
} from "../../../../lib/server/shop-payments";
import { logError } from "../../../../lib/server/log";

export async function GET(request: Request) {
  const user = await getCustomerUser();
  if (!user) {
    return Response.json(
      {
        signedIn: false,
        balance: 0,
        memberDiscountPercent: SHOP_MEMBER_DISCOUNT_PERCENT,
        pointsPerDollar: SHOP_LOYALTY_POINTS_PER_DOLLAR,
        entries: [],
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }
  try {
    const db = getD1();
    const [sumRow, recent] = await Promise.all([
      db
        .prepare(
          "SELECT COALESCE(SUM(points_delta), 0) AS balance FROM shop_loyalty_ledger WHERE account_user_id = ?",
        )
        .bind(user.accountUserId)
        .first<{ balance: number }>(),
      db
        .prepare(
          "SELECT id, order_id, points_delta, reason, created_at FROM shop_loyalty_ledger WHERE account_user_id = ? ORDER BY created_at DESC LIMIT 12",
        )
        .bind(user.accountUserId)
        .all<{
          id: string;
          order_id: string | null;
          points_delta: number;
          reason: string;
          created_at: string;
        }>(),
    ]);
    return Response.json(
      {
        signedIn: true,
        balance: Number(sumRow?.balance ?? 0),
        memberDiscountPercent: SHOP_MEMBER_DISCOUNT_PERCENT,
        pointsPerDollar: SHOP_LOYALTY_POINTS_PER_DOLLAR,
        entries: recent.results ?? [],
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    logError("shop.loyalty.read", error, { request });
    return Response.json(
      {
        signedIn: true,
        balance: 0,
        memberDiscountPercent: SHOP_MEMBER_DISCOUNT_PERCENT,
        pointsPerDollar: SHOP_LOYALTY_POINTS_PER_DOLLAR,
        entries: [],
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }
}
