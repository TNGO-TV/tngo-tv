import { headers, json, type BillingRequest } from "./response";
import { billingCsv } from "../billing-documents";

const ROUTE_FILTER_RE = /^tngo\.[a-z0-9_-]{1,64}$/;

function maskReplyEmail(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0) return "";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  return `${local[0]}***@${domain}`;
}

export async function enquiries({ db, request }: BillingRequest) {
  const url = new URL(request.url);
  const routeParam = url.searchParams.get("route")?.trim() ?? "";
  if (routeParam && !ROUTE_FILTER_RE.test(routeParam)) {
    return json({ code: "INVALID_ROUTE_FILTER" }, 400);
  }

  // Explicit single-record reply access: scoped by enquiry ID and purpose=reply.
  const singleId = url.searchParams.get("id")?.trim() ?? "";
  if (singleId && url.searchParams.get("purpose") === "reply") {
    const row = await db
      .prepare(
        `SELECT e.id, e.public_reference, COALESCE(r.route_id, 'tngo.unassigned') AS route_id,
                e.subject AS title, e.message, e.sender_name, e.reply_email,
                e.status, e.created_at
         FROM brand_enquiries e
         LEFT JOIN tngo_enquiry_routing r
           ON r.enquiry_id = e.id AND r.organization_id = e.organization_id
         WHERE e.organization_id = 'org_tngo' AND e.id = ?
         LIMIT 1`,
      )
      .bind(singleId)
      .first<Record<string, unknown>>();
    if (!row) return json({ code: "ENQUIRY_NOT_FOUND" }, 404);
    return json({ row });
  }

  const routeWhere = routeParam ? " AND r.route_id = ?" : "";
  const binds = routeParam ? [routeParam] : [];

  if (url.searchParams.get("format") === "csv") {
    const stmt = db.prepare(
      `SELECT e.public_reference, COALESCE(r.route_id, 'tngo.unassigned') AS route_id,
              e.subject AS title, e.status, e.created_at
       FROM brand_enquiries e
       LEFT JOIN tngo_enquiry_routing r
         ON r.enquiry_id = e.id AND r.organization_id = e.organization_id
       WHERE e.organization_id = 'org_tngo'${routeWhere}
       ORDER BY e.created_at DESC
       LIMIT 10001`,
    );
    const all = (await (binds.length ? stmt.bind(...binds) : stmt).all<Record<string, unknown>>())
      .results;
    if (all.length > 10000) return json({ code: "EXPORT_TOO_LARGE" }, 413);
    return new Response(
      billingCsv(all, ["public_reference", "route_id", "title", "status", "created_at"]),
      {
        headers: {
          ...headers,
          "x-content-type-options": "nosniff",
          "content-type": "text/csv;charset=utf-8",
          "content-disposition": 'attachment; filename="enquiries.csv"',
        },
      },
    );
  }

  const listStmt = db.prepare(
    `SELECT e.id, e.public_reference, COALESCE(r.route_id, 'tngo.unassigned') AS route_id,
            e.subject AS title, e.reply_email, e.status, e.created_at
     FROM brand_enquiries e
     LEFT JOIN tngo_enquiry_routing r
       ON r.enquiry_id = e.id AND r.organization_id = e.organization_id
     WHERE e.organization_id = 'org_tngo'${routeWhere}
     ORDER BY e.created_at DESC
     LIMIT 1000`,
  );
  const rawRows = (
    await (binds.length ? listStmt.bind(...binds) : listStmt).all<Record<string, unknown>>()
  ).results;
  const rows = rawRows.map(({ reply_email, ...rest }) => ({
    ...rest,
    reply_contact_masked: maskReplyEmail(reply_email),
  }));
  return json({ rows });
}
