import { headers, json, type BillingRequest } from "./response";
import { billingCsv } from "../billing-documents";
export async function enquiries({ db, request }: BillingRequest) {
  const rows = (
    await db
      .prepare(
        "SELECT id,subject AS title,message,sender_name,reply_email,status,created_at FROM brand_enquiries WHERE organization_id='org_tngo' ORDER BY created_at DESC LIMIT 1000",
      )
      .all()
  ).results;
  if (new URL(request.url).searchParams.get("format") === "csv") {
    const all = (
      await db
        .prepare(
          "SELECT subject AS title,message,sender_name,reply_email,status,created_at FROM brand_enquiries WHERE organization_id='org_tngo' ORDER BY created_at DESC LIMIT 10001",
        )
        .all<Record<string, unknown>>()
    ).results;
    if (all.length > 10000) return json({ code: "EXPORT_TOO_LARGE" }, 413);
    return new Response(
      billingCsv(all, ["title", "message", "sender_name", "reply_email", "status", "created_at"]),
      {
        headers: {
          ...headers,
          "content-type": "text/csv;charset=utf-8",
          "content-disposition": 'attachment; filename="enquiries.csv"',
        },
      },
    );
  }
  return json({ rows });
}
