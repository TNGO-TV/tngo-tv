import { readBillingInput } from "../../../../lib/server/billing-input";
import { billingCsv, billingInvoicePdf } from "../../../../lib/server/billing-documents";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { requireSameOrigin } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { requireAcademyStudio } from "../../../../lib/server/academy-studio";
import { CommerceError } from "../../../../lib/domain/commerce-policy";
import {
  addAvailability,
  billingOrders,
  cancelBillingOrder,
  createAdvertisingInvoice,
  listAvailability,
  reserveBooking,
  startBillingPayment,
} from "../../../../lib/server/native-billing";
import {
  connectBillingAccount,
  listBillingSettlements,
  payBillingSettlement,
} from "../../../../lib/server/billing-settlements";
const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
async function handle(request: Request, scope: string) {
  try {
    const mutation = request.method === "POST";
    if (mutation) {
      const error = requireSameOrigin(request);
      if (error) return error;
    }
    if (scope === "availability" && !mutation)
      return json({ rows: await listAvailability(getD1().withSession("first-primary")) });
    const user = getCustomerContext()?.user;
    if (!user) return json({ code: "ACCOUNT_REQUIRED" }, 401);
    const ownerScopes = ["advertising-studio", "enquiries"];
    let owner = false;
    if (ownerScopes.includes(scope) || (scope === "settlements" && mutation)) {
      // Connect onboarding belongs to the signed-in recipient, payouts to the owner.
      if (scope !== "settlements") {
        const auth = await requireStudioOwner(request);
        if (auth.response) return auth.response;
        owner = true;
      }
    }
    let instructor = false;
    if (scope === "instructor") {
      const auth = await requireAcademyStudio(request);
      if (auth.response) return auth.response;
      instructor =
        auth.principal.isOwner ||
        auth.principal.channels.some(
          (c) => c.channelType === "instructor" && ["brand_admin", "brand_editor"].includes(c.role),
        );
      if (!instructor) return json({ code: "INSTRUCTOR_REQUIRED" }, 403);
    }
    const db = getD1().withSession("first-primary");
    const input = mutation ? await readBillingInput(request) : {};
    if (
      mutation &&
      input.editorAccountUserId !== undefined &&
      input.editorAccountUserId !== user.accountUserId
    )
      return json({ code: "ACCOUNT_CHANGED" }, 409);
    if (
      ["invoices", "advertising-studio", "creator-settlements"].includes(scope) &&
      !mutation &&
      new URL(request.url).searchParams.get("document")
    ) {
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
    if (scope === "bookings" || scope === "instructor") {
      if (!mutation) {
        if (instructor)
          return json({
            rows: [
              ...(
                await db
                  .prepare(
                    "SELECT o.* FROM billing_orders o WHERE o.beneficiary_account_user_id=? ORDER BY o.created_at DESC LIMIT 100",
                  )
                  .bind(user.accountUserId)
                  .all()
              ).results,
              ...(
                await db
                  .prepare(
                    "SELECT id,title,starts_at,ends_at,amount_minor,currency,'available' AS status FROM billing_availability s WHERE instructor_account_user_id=? AND active=1 AND NOT EXISTS(SELECT 1 FROM billing_orders o WHERE o.slot_id=s.id AND o.status NOT IN('cancelled','refunded','failed','expired')) ORDER BY starts_at LIMIT 100",
                  )
                  .bind(user.accountUserId)
                  .all()
              ).results,
            ],
            availability: (
              await db
                .prepare(
                  "SELECT * FROM billing_availability WHERE instructor_account_user_id=? ORDER BY starts_at DESC LIMIT 100",
                )
                .bind(user.accountUserId)
                .all()
            ).results,
          });
        return json({
          rows: (await billingOrders(db, user.accountUserId)).filter((o) => o.kind === "booking"),
        });
      }
      if (input.action === "availability" && instructor)
        return json(await addAvailability(db, user.accountUserId, input));
      if (input.action === "book" && scope === "bookings") {
        const order = await reserveBooking(db, user.accountUserId, String(input.slotId));
        return json(await startBillingPayment(db, order, user.accountUserId, user.email));
      }
      if (input.action === "pay" && scope === "bookings")
        return json(
          await startBillingPayment(db, String(input.id), user.accountUserId, user.email),
        );
      if (input.action === "cancel") {
        if (instructor) {
          const slot = await db
            .prepare(
              "SELECT id FROM billing_availability WHERE id=? AND instructor_account_user_id=?",
            )
            .bind(input.id, user.accountUserId)
            .first();
          if (slot) {
            await db
              .prepare(
                "UPDATE billing_availability SET active=0 WHERE id=? AND instructor_account_user_id=?",
              )
              .bind(input.id, user.accountUserId)
              .run();
            return json({ status: "cancelled" });
          }
        }
        return json(await cancelBillingOrder(db, String(input.id), user.accountUserId));
      }
    }
    if (scope === "advertising" || scope === "advertising-studio") {
      if (!mutation)
        return json({
          rows: (await billingOrders(db, owner ? null : user.accountUserId)).filter(
            (o) => o.kind === "advertising",
          ),
        });
      if (input.action === "create" && owner)
        return json(await createAdvertisingInvoice(db, input));
      if (input.action === "pay" && !owner)
        return json(
          await startBillingPayment(db, String(input.id), user.accountUserId, user.email),
        );
      if (input.action === "cancel" && owner)
        return json(
          await cancelBillingOrder(db, String(input.id), user.accountUserId, true, "advertising"),
        );
    }
    if (scope === "invoices" && !mutation) {
      const orders = await billingOrders(db, user.accountUserId);
      const courses = (
        await db
          .prepare(
            "SELECT o.id,c.title,o.amount_minor,o.currency,o.status,o.created_at FROM academy_d1_checkouts o JOIN courses c ON c.id=o.course_id WHERE o.account_user_id=? ORDER BY o.created_at DESC LIMIT 100",
          )
          .bind(user.accountUserId)
          .all()
      ).results;
      const creatorInvoices = await listBillingSettlements(db, user.accountUserId);
      return json({ rows: [...orders, ...courses, ...creatorInvoices] });
    }
    if (scope === "settlements" || scope === "creator-settlements") {
      if (!mutation) {
        if (scope === "creator-settlements")
          return json({ rows: await listBillingSettlements(db, user.accountUserId) });
        const auth = await requireStudioOwner(request);
        if (auth.response) return auth.response;
        return json({ rows: await listBillingSettlements(db, null) });
      }
      if (input.action === "connect") {
        const recipient = await db
          .prepare(
            "SELECT 1 FROM channel_memberships m JOIN channels c ON c.id=m.channel_id AND c.organization_id=m.organization_id WHERE m.account_user_id=? AND m.status='active' AND m.role IN('brand_admin','brand_editor') AND c.organization_id='org_tngo' AND c.channel_type IN('creator','instructor') LIMIT 1",
          )
          .bind(user.accountUserId)
          .first();
        if (!recipient) return json({ code: "CREATOR_REQUIRED" }, 403);
        return json(await connectBillingAccount(db, user.accountUserId, user.email));
      }
      const auth = await requireStudioOwner(request);
      if (auth.response) return auth.response;
      if (input.action === "pay") return json(await payBillingSettlement(db, String(input.id)));
    }
    if (scope === "enquiries" && !mutation) {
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
          billingCsv(all, [
            "title",
            "message",
            "sender_name",
            "reply_email",
            "status",
            "created_at",
          ]),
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
    return json({ code: "INVALID_ACTION" }, 400);
  } catch (e) {
    return json(
      { code: e instanceof CommerceError ? e.code : "BILLING_UNAVAILABLE" },
      e instanceof CommerceError ? e.status : 503,
    );
  }
}
export async function GET(request: Request, { params }: { params: Promise<{ scope: string }> }) {
  return handle(request, (await params).scope);
}
export async function POST(request: Request, { params }: { params: Promise<{ scope: string }> }) {
  return handle(request, (await params).scope);
}
