import { logError } from "../../../../lib/server/log";
import { readBillingInput } from "../../../../lib/server/billing-input";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { requireSameOrigin } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { requireAcademyStudio } from "../../../../lib/server/academy-studio";
import { CommerceError } from "../../../../lib/domain/commerce-policy";
import { listAvailability } from "../../../../lib/server/native-billing";
import { json } from "../../../../lib/server/billing/response";
import { invoiceDocument } from "../../../../lib/server/billing/documents";
import { bookings } from "../../../../lib/server/billing/bookings";
import { advertising } from "../../../../lib/server/billing/advertising";
import { invoices } from "../../../../lib/server/billing/invoices";
import { settlements } from "../../../../lib/server/billing/settlements";
import { enquiries } from "../../../../lib/server/billing/enquiries";
async function handle(request: Request, scope: string) {
  try {
    const mutation = request.method === "POST";
    if (mutation) {
      const error = requireSameOrigin(request);
      if (error) return error;
    }
    if (scope === "availability" && !mutation) {
      const rows = await listAvailability(
        getD1().withSession("first-primary"),
        new URL(request.url).searchParams.get("cursor"),
      );
      return json({ rows, nextCursor: rows.nextCursor });
    }
    const user = getCustomerContext()?.user;
    if (!user) return json({ code: "ACCOUNT_REQUIRED" }, 401);
    const owner = scope === "advertising-studio" || scope === "enquiries";
    if (owner) {
      const auth = await requireStudioOwner(request);
      if (auth.response) return auth.response;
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

    const context = { db, user, mutation, scope, input, request, owner, instructor };
    if (
      !mutation &&
      ["invoices", "advertising-studio", "creator-settlements"].includes(scope) &&
      new URL(request.url).searchParams.get("document")
    )
      return await invoiceDocument(context);
    switch (scope) {
      case "bookings":
      case "instructor":
        return await bookings(context);
      case "advertising":
      case "advertising-studio":
        return await advertising(context);
      case "invoices":
        if (!mutation) return await invoices(context);
        break;
      case "settlements":
      case "creator-settlements":
        return await settlements(context);
      case "enquiries":
        if (!mutation) return await enquiries(context);
        break;
    }
    return json({ code: "INVALID_ACTION" }, 400);
  } catch (e) {
    const status = e instanceof CommerceError ? e.status : 503;
    if (
      status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && e.name === "AbortError")
    )
      logError("payments.billing.dispatch", e, { request, status });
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
