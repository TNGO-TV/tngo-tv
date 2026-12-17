import { json, type BillingRequest } from "./response";
import { readPageCursor, cursorPage } from "../../domain/page-cursor";
import { CommerceError } from "../../domain/commerce-policy";
export async function invoices({ db, user, request }: BillingRequest) {
  const scope = `invoices:${user.accountUserId}`;
  const after = readPageCursor(new URL(request.url).searchParams.get("cursor"), scope, () => {
    throw new CommerceError("INVALID_CURSOR", 400);
  });
  const rows = (
    await db
      .prepare(
        `SELECT * FROM (
    SELECT id,title,amount_minor,currency,status,created_at,'order:'||id AS page_key FROM billing_orders WHERE account_user_id=?
    UNION ALL SELECT o.id,c.title,o.amount_minor,o.currency,o.status,o.created_at,'course:'||o.id FROM academy_d1_checkouts o JOIN courses c ON c.id=o.course_id WHERE o.account_user_id=?
    UNION ALL SELECT s.id,o.title,s.amount_minor,s.currency,s.status,s.created_at,'settlement:'||s.id FROM billing_settlements s JOIN billing_orders o ON o.id=s.order_id WHERE s.account_user_id=?
  ) WHERE (? IS NULL OR created_at<? OR (created_at=? AND page_key>?)) ORDER BY created_at DESC,page_key LIMIT 101`,
      )
      .bind(
        user.accountUserId,
        user.accountUserId,
        user.accountUserId,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[1] ?? null,
      )
      .all<{ id: string; created_at: string; page_key: string }>()
  ).results;
  const page = cursorPage(rows, 100, scope, (row) => [row.created_at, row.page_key]);
  return json({ rows: page.map(({ page_key: _key, ...row }) => row), nextCursor: page.nextCursor });
}
