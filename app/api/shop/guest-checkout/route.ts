import { getD1 } from "../../../../db";
import { requireSameOrigin } from "../../../../lib/server/request";
import { createTwoACheckoutIntent } from "../../../../lib/server/shop-payments";
import { logError } from "../../../../lib/server/log";

type GuestCheckoutPayload = {
  productId?: string;
  quantity?: number;
  email?: string;
  phone?: string;
  fullName?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  idVerifiedConfirmed?: boolean;
  fflChoice?: string;
};

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let body: GuestCheckoutPayload;
  try {
    body = (await request.json()) as GuestCheckoutPayload;
  } catch {
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const productId = clean(body.productId, 120);
  const quantity = Math.max(1, Math.min(20, Math.floor(Number(body.quantity) || 1)));
  const email = clean(body.email, 254).toLowerCase();
  const phone = clean(body.phone, 40);
  const fullName = clean(body.fullName, 160);
  const addressLine1 = clean(body.addressLine1, 200);
  const addressLine2 = clean(body.addressLine2, 200);
  const city = clean(body.city, 100);
  const state = clean(body.state, 60);
  const postalCode = clean(body.postalCode, 24);
  const fflChoice = clean(body.fflChoice, 240);
  const idVerifiedConfirmed = body.idVerifiedConfirmed === true;

  if (!productId || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !phone || !fullName) {
    return Response.json(
      { error: "MISSING_CONTACT", message: "Enter your full name, valid email, and phone number." },
      { status: 400 },
    );
  }
  if (!addressLine1 || !city || !state || !postalCode) {
    return Response.json(
      {
        error: "MISSING_ADDRESS",
        message: "Enter your complete street address, city, state, and ZIP.",
      },
      { status: 400 },
    );
  }
  if (!idVerifiedConfirmed) {
    return Response.json(
      {
        error: "ID_CHECK_REQUIRED",
        message: "Confirm you are 18+ and ready for standard ID verification.",
      },
      { status: 400 },
    );
  }

  try {
    const db = getD1();
    const product = await db
      .prepare(
        "SELECT id, title, price_minor, currency, stock, status FROM shop_products WHERE (id = ? OR slug = ?) AND status = 'published' LIMIT 1",
      )
      .bind(productId, productId)
      .first<{
        id: string;
        title: string;
        price_minor: number;
        currency: string;
        stock: number;
        status: string;
      }>();

    if (!product || product.stock < quantity) {
      return Response.json(
        { error: "PRODUCT_UNAVAILABLE", message: "This item is currently out of stock." },
        { status: 409 },
      );
    }

    const subtotalMinor = product.price_minor * quantity;
    const checkoutId = crypto.randomUUID();
    const intent = createTwoACheckoutIntent({
      checkoutId,
      amountMinor: subtotalMinor,
      currency: product.currency || "USD",
      customerEmail: email,
      customerPhone: phone,
      fflChoice,
    });

    await db
      .prepare(
        `INSERT INTO shop_guest_checkouts
          (id, email, phone, full_name, address_line1, address_line2, city, state, postal_code, id_verified_confirmed, ffl_choice, items_json, subtotal_minor, currency, payment_provider, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        checkoutId,
        email,
        phone,
        fullName,
        addressLine1,
        addressLine2,
        city,
        state,
        postalCode,
        1,
        fflChoice,
        JSON.stringify([
          {
            productId: product.id,
            title: product.title,
            quantity,
            priceMinor: product.price_minor,
          },
        ]),
        subtotalMinor,
        product.currency || "USD",
        intent.provider,
        intent.status,
      )
      .run();

    return Response.json(
      {
        ok: true,
        checkoutId,
        reference: intent.reference,
        provider: intent.provider,
        status: intent.status,
        subtotalMinor,
        currency: product.currency || "USD",
      },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    logError("shop.guest_checkout.create", error, { request });
    return Response.json(
      {
        error: "CHECKOUT_UNAVAILABLE",
        message: "Unable to start checkout right now. Please retry.",
      },
      { status: 500 },
    );
  }
}
