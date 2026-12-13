import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { getCustomerContext } from "../../../../../lib/server/customer-context";
import { requireSameOrigin } from "../../../../../lib/server/request";
import { readJsonBody, JsonBodyError } from "../../../../../lib/server/json-body";
import { logError, logEvent } from "../../../../../lib/server/log";
import {
  authorizeTngoSandboxCharge,
  calculateLoyaltyPointsEarned,
  calculateMemberPriceMinor,
  resolveTwoAPaymentProvider,
} from "../../../../../lib/server/shop-payments";

type CartProductRow = {
  product_id: string;
  quantity: number;
  title: string;
  price_minor: number;
  stock: number;
  status: string;
  requires_ffl: number | null;
};

type FflInput = {
  licenseNumber?: string;
  businessName?: string;
  dbaName?: string;
  city?: string;
  state?: string;
  zip?: string;
};

export async function POST(request: Request) {
  try {
    const originError = requireSameOrigin(request);
    if (originError) return originError;

    if (
      resolveTwoAPaymentProvider(env as unknown as Record<string, unknown>) !== "tngo_pay_sandbox"
    ) {
      return Response.json(
        {
          error: "SANDBOX_DISABLED",
          message: "Sandbox checkout is disabled while a live payment gateway is active.",
        },
        { status: 403, headers: { "cache-control": "private, no-store" } },
      );
    }

    const customer = getCustomerContext()?.user;
    if (!customer) {
      return Response.json(
        { error: "SIGN_IN_REQUIRED", message: "Please sign in to complete checkout." },
        { status: 401, headers: { "cache-control": "private, no-store" } },
      );
    }

    const body = (await readJsonBody(request, 16384)) as {
      fullName?: string;
      email?: string;
      phone?: string;
      street?: string;
      city?: string;
      state?: string;
      zip?: string;
      ageConfirmed?: boolean;
      sandboxScenario?: "approve" | "decline";
      idempotencyKey?: string;
      fflDealer?: FflInput | null;
    };

    const fullName = typeof body?.fullName === "string" ? body.fullName.trim().slice(0, 120) : "";
    const email = typeof body?.email === "string" ? body.email.trim().slice(0, 160) : "";
    const phone = typeof body?.phone === "string" ? body.phone.trim().slice(0, 32) : "";
    const street = typeof body?.street === "string" ? body.street.trim().slice(0, 160) : "";
    const city = typeof body?.city === "string" ? body.city.trim().slice(0, 80) : "";
    const state =
      typeof body?.state === "string" ? body.state.trim().toUpperCase().slice(0, 2) : "";
    const zip = typeof body?.zip === "string" ? body.zip.replace(/\D/g, "").slice(0, 5) : "";
    const ageConfirmed = body?.ageConfirmed === true;
    const scenario = body?.sandboxScenario === "decline" ? "decline" : "approve";
    const idempotencyKey =
      typeof body?.idempotencyKey === "string" && body.idempotencyKey.trim().length >= 8
        ? body.idempotencyKey.trim().slice(0, 64)
        : `sbx_${crypto.randomUUID()}`;

    if (
      !fullName ||
      !email.includes("@") ||
      !street ||
      !city ||
      !/^[A-Z]{2}$/.test(state) ||
      zip.length < 5
    ) {
      return Response.json(
        {
          error: "INVALID_SHIPPING",
          message: "Please complete your name, email, and US shipping address.",
        },
        { status: 400, headers: { "cache-control": "private, no-store" } },
      );
    }
    if (!ageConfirmed) {
      return Response.json(
        {
          error: "AGE_CONFIRMATION_REQUIRED",
          message: "Please confirm you meet the legal age requirement.",
        },
        { status: 400, headers: { "cache-control": "private, no-store" } },
      );
    }

    const db = getD1().withSession("first-primary");

    // Idempotency replay check
    const existing = await db
      .prepare(
        "SELECT id, amount_minor, status FROM shop_orders WHERE account_user_id = ? AND checkout_key = ?",
      )
      .bind(customer.accountUserId, idempotencyKey)
      .first<{ id: string; amount_minor: number; status: string }>();
    if (existing) {
      return Response.json(
        {
          ok: true,
          orderId: existing.id,
          amountMinor: existing.amount_minor,
          status: existing.status,
          receiptUrl: `/shop/orders/${encodeURIComponent(existing.id)}`,
        },
        { status: 200, headers: { "cache-control": "private, no-store" } },
      );
    }

    const cartRows = await db
      .prepare(
        `SELECT i.product_id, i.quantity, p.title, p.price_minor, p.stock, p.status, p.requires_ffl
         FROM shop_cart_items i
         JOIN shop_products p ON p.id = i.product_id
         WHERE i.account_user_id = ?
         ORDER BY i.product_id`,
      )
      .bind(customer.accountUserId)
      .all<CartProductRow>();

    const items = cartRows.results ?? [];
    if (items.length === 0) {
      return Response.json(
        { error: "CART_EMPTY", message: "Your cart is empty." },
        { status: 400, headers: { "cache-control": "private, no-store" } },
      );
    }

    for (const item of items) {
      if (item.status !== "published" || item.stock < item.quantity) {
        return Response.json(
          {
            error: "SHOP_STOCK_CHANGED",
            message: `${item.title} stock changed. Please review your cart.`,
          },
          { status: 409, headers: { "cache-control": "private, no-store" } },
        );
      }
    }

    const requiresFfl = items.some((i) => Number(i.requires_ffl ?? 0) === 1);
    const ffl = body?.fflDealer && typeof body.fflDealer === "object" ? body.fflDealer : null;
    const fflLicense =
      typeof ffl?.licenseNumber === "string" ? ffl.licenseNumber.trim().slice(0, 32) : "";
    const fflName =
      typeof ffl?.businessName === "string" ? ffl.businessName.trim().slice(0, 140) : "";

    if (requiresFfl && (!fflLicense || !fflName)) {
      return Response.json(
        {
          error: "FFL_REQUIRED",
          message: "Your cart contains a firearm. Please choose your local FFL dealer first.",
        },
        { status: 400, headers: { "cache-control": "private, no-store" } },
      );
    }

    const retailSubtotalMinor = items.reduce((sum, i) => sum + i.price_minor * i.quantity, 0);
    const payableMinor = calculateMemberPriceMinor(retailSubtotalMinor);
    const discountMinor = Math.max(0, retailSubtotalMinor - payableMinor);
    const loyaltyPointsEarned = calculateLoyaltyPointsEarned(payableMinor);

    const orderId = `ord_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const charge = authorizeTngoSandboxCharge({
      orderId,
      amountMinor: payableMinor,
      scenario,
    });

    if (!charge.approved) {
      return Response.json(
        { error: charge.code, message: charge.message },
        { status: 402, headers: { "cache-control": "private, no-store" } },
      );
    }

    const shippingJson = JSON.stringify({
      sandbox: true,
      gateway: charge.provider,
      reference: charge.reference,
      authorizedAt: charge.authorizedAt,
      recipient: { fullName, email, phone, street, city, state, zip },
      retailSubtotalMinor,
      memberDiscountMinor: discountMinor,
      loyaltyPointsEarned,
      fflDealer: fflLicense
        ? {
            licenseNumber: fflLicense,
            businessName: fflName,
            dbaName: typeof ffl?.dbaName === "string" ? ffl.dbaName.trim().slice(0, 140) : "",
            city: typeof ffl?.city === "string" ? ffl.city.trim().slice(0, 80) : "",
            state: typeof ffl?.state === "string" ? ffl.state.trim().toUpperCase().slice(0, 2) : "",
            zip: typeof ffl?.zip === "string" ? ffl.zip.replace(/\D/g, "").slice(0, 5) : "",
          }
        : null,
    });

    const ledgerId = `loy_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    await db.batch([
      db
        .prepare(
          `INSERT INTO shop_orders (
            id, account_user_id, checkout_key, amount_minor, currency, status, shipping_json
          ) VALUES (?, ?, ?, ?, 'USD', 'paid', ?)`,
        )
        .bind(orderId, customer.accountUserId, idempotencyKey, payableMinor, shippingJson),
      ...items.map((item) =>
        db
          .prepare(
            `INSERT INTO shop_order_items (order_id, product_id, title, price_minor, quantity)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(orderId, item.product_id, item.title, item.price_minor, item.quantity),
      ),
      db
        .prepare("DELETE FROM shop_cart_items WHERE account_user_id = ?")
        .bind(customer.accountUserId),
      db
        .prepare(
          `INSERT INTO shop_loyalty_ledger (id, account_user_id, order_id, points_delta, reason)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(
          ledgerId,
          customer.accountUserId,
          orderId,
          loyaltyPointsEarned,
          `TNGO Store order ${orderId} (sandbox)`,
        ),
    ]);

    logEvent("shop.checkout.sandbox.paid", { request, status: 200 });
    return Response.json(
      {
        ok: true,
        orderId,
        reference: charge.reference,
        provider: charge.provider,
        retailSubtotalMinor,
        discountMinor,
        amountMinor: payableMinor,
        loyaltyPointsEarned,
        receiptUrl: `/shop/orders/${encodeURIComponent(orderId)}`,
      },
      { status: 200, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof JsonBodyError) {
      return Response.json({ error: error.code }, { status: 400 });
    }
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("SHOP_STOCK_CHANGED")) {
      return Response.json(
        { error: "SHOP_STOCK_CHANGED", message: "Item stock changed. Please refresh your cart." },
        { status: 409, headers: { "cache-control": "private, no-store" } },
      );
    }
    logError("shop.checkout.sandbox", error, { request, status: 500 });
    return Response.json(
      { error: "CHECKOUT_FAILED", message: "Checkout could not complete. Please retry." },
      { status: 500, headers: { "cache-control": "private, no-store" } },
    );
  }
}
