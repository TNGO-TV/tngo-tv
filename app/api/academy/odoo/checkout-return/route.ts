import { NextResponse } from "next/server";
import {
  AcademyLearnerInputError,
  academyLearnerError,
  requireAcademyLearner,
} from "../../../../../lib/server/academy-learner";
import {
  completeOdooPaidCheckout,
  findOrCreatePartner,
  odooTestCopy,
  odooTestCopyConfigured,
  parseOdooCourseId,
} from "../../../../../lib/server/academy-odoo";
import { env } from "cloudflare:workers";

/** Stripe success return: verify test session, enrol on the test copy, redirect to the course. */
export async function GET(request: Request) {
  if (!odooTestCopyConfigured()) {
    return academyLearnerError(new AcademyLearnerInputError("ACADEMY_ODOO_UNAVAILABLE", "Checkout is unavailable.", 503));
  }
  const auth = await requireAcademyLearner(request);
  // Allow return without Clerk by accepting the same local auth headers used in proof;
  // browser users who are signed in still work. If unauthenticated, bounce to course list.
  const url = new URL(request.url);
  const orderId = url.searchParams.get("order")?.trim() ?? "";
  const sessionId = url.searchParams.get("session_id")?.trim() ?? "";
  const saleMatch = /^odoo_so_(\d+)$/.exec(orderId);
  if (!saleMatch || !sessionId.startsWith("cs_test_")) {
    return NextResponse.redirect(new URL("/academy", url.origin));
  }
  if (auth.response) {
    // Preserve session for after sign-in
    return NextResponse.redirect(new URL(`/sign-in?return_to=${encodeURIComponent(`/api/academy/odoo/checkout-return?order=${orderId}&session_id=${sessionId}`)}`, url.origin));
  }
  try {
    const key = env.STRIPE_TEST_SECRET_KEY?.trim() ?? "";
    if (!key.startsWith("sk_test_")) throw new AcademyLearnerInputError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Checkout is unavailable.", 503);
    const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { authorization: `Bearer ${key}` },
    });
    const session = (await response.json()) as {
      payment_status?: string;
      payment_intent?: string | null;
      metadata?: { academy_course_id?: string; academy_account_user_id?: string };
      livemode?: boolean;
      client_reference_id?: string;
    };
    if (!response.ok || session.livemode !== false || session.payment_status !== "paid" || session.client_reference_id !== orderId || session.metadata?.academy_account_user_id !== auth.principal.accountUserId) {
      return NextResponse.redirect(new URL("/academy", url.origin));
    }
    const courseId = session.metadata?.academy_course_id ?? "";
    const channelId = parseOdooCourseId(courseId);
    if (channelId == null) return NextResponse.redirect(new URL("/academy", url.origin));
    const partnerId = await findOrCreatePartner({
      email: auth.principal!.actor,
      name: auth.principal!.actor,
      clerkUserId: auth.principal!.accountUserId,
    });
    const order = (await odooTestCopy<Array<{ partner_id: [number, string] }>>("sale.order", "search_read", { domain: [["id", "=", Number(saleMatch[1])]], fields: ["partner_id"], limit: 1 }))[0];
    if (order?.partner_id[0] !== partnerId) return NextResponse.redirect(new URL("/academy", url.origin));
    await completeOdooPaidCheckout({
      saleOrderId: Number(saleMatch[1]),
      channelId,
      partnerId,
      stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : null,
      stripeSessionId: sessionId,
    });
    const channel = (await odooTestCopy<Array<{ website_url?: string }>>("slide.channel", "search_read", {
      domain: [["id", "=", channelId]],
      fields: ["website_url"],
      limit: 1,
    }))[0];
    const slug = channel?.website_url?.split("/").filter(Boolean).pop() ?? `course-${channelId}`;
    return NextResponse.redirect(new URL(`/academy/courses/${encodeURIComponent(slug)}`, url.origin));
  } catch (reason) {
    return academyLearnerError(reason);
  }
}
