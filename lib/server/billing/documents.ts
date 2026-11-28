import { headers, json, type BillingRequest } from "./response";
import { billingInvoicePdf } from "../billing-documents";
export async function invoiceDocument({ db, user, request, owner, scope }: BillingRequest) {
  const id = new URL(request.url).searchParams.get("document");
  const creatorRecord = ["invoices", "creator-settlements"].includes(scope)
    ? await db
        .prepare(
          "SELECT s.id,o.title,s.amount_minor,s.currency,s.status,s.created_at FROM billing_settlements s JOIN billing_orders o ON o.id=s.order_id WHERE s.id=? AND s.account_user_id=?",
        )
        .bind(id, user.accountUserId)
        .first<{
          id: string;
          title: string;
          amount_minor: number;
          currency: string;
          status: string;
          created_at: string;
        }>()
    : null;
  const record =
    creatorRecord ??
    (await db
      .prepare(
        "SELECT id,title,amount_minor,currency,status,created_at FROM billing_orders WHERE id=? AND (?=1 OR account_user_id=?)",
      )
      .bind(id, owner ? 1 : 0, user.accountUserId)
      .first<{
        id: string;
        title: string;
        amount_minor: number;
        currency: string;
        status: string;
        created_at: string;
      }>());
  const course =
    record || scope === "creator-settlements"
      ? null
      : await db
          .prepare(
            "SELECT o.id,c.title,o.amount_minor,o.currency,o.status,o.created_at FROM academy_d1_checkouts o JOIN courses c ON c.id=o.course_id WHERE o.id=? AND o.account_user_id=?",
          )
          .bind(id, user.accountUserId)
          .first<{
            id: string;
            title: string;
            amount_minor: number;
            currency: string;
            status: string;
            created_at: string;
          }>();
  const row = record ?? course;
  if (!row) return json({ code: "INVOICE_NOT_FOUND" }, 404);
  return new Response(billingInvoicePdf(row), {
    headers: {
      ...headers,
      "content-type": "application/pdf",
      "content-disposition": 'inline; filename="invoice.pdf"',
    },
  });
}
