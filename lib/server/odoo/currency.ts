import { env } from "cloudflare:workers";
import { odooTestCopy } from "../odoo-test-copy";
import { cacheRemember } from "./cache";
import { getAcademyOdooConfig } from "./config";
import { settlementCurrency } from "../../domain/commerce-currency";

/**
 * Resolve active res.currency id by ISO name (e.g. USD).
 * Does not change company fiscal country — order/pricelist currency only.
 */
export async function resolveOdooCurrencyId(name: string = settlementCurrency()): Promise<number> {
  const code = name.trim().toUpperCase();
  return cacheRemember(`odoo:currency:${code}`, async () => {
    const rows = await odooTestCopy<Array<{ id: number; name: string; active: boolean }>>("res.currency", "search_read", {
      domain: [["name", "=", code], ["active", "=", true]],
      fields: ["id", "name", "active"],
      limit: 1,
    });
    const id = rows[0]?.id;
    if (!id) throw new Error(`ODOO_CURRENCY_MISSING:${code}`);
    return id;
  });
}

/**
 * Prefer a USD pricelist for Academy visitor orders.
 * Order: ACADEMY_ODOO_USD_PRICELIST_ID → TNGO_SHOP_ODOO_PRICELIST_ID →
 * first company/shared pricelist whose currency is USD.
 * Returns null if none — callers may still stamp currency_id on the order.
 */
export async function resolveUsdPricelistId(): Promise<number | null> {
  const config = getAcademyOdooConfig();
  const academy = Number(env.ACADEMY_ODOO_USD_PRICELIST_ID?.trim() || "");
  const shop = Number(env.TNGO_SHOP_ODOO_PRICELIST_ID?.trim() || "");
  const configured =
    Number.isSafeInteger(academy) && academy > 0 ? academy
    : Number.isSafeInteger(shop) && shop > 0 ? shop
    : 0;

  if (configured > 0) {
    return cacheRemember(`odoo:pricelist:id:${configured}`, async () => {
      const rows = await odooTestCopy<Array<{ id: number; active: boolean; currency_id: [number, string] }>>(
        "product.pricelist",
        "search_read",
        { domain: [["id", "=", configured]], fields: ["id", "active", "currency_id"], limit: 1 },
      );
      const row = rows[0];
      if (!row?.active || row.currency_id?.[1] !== settlementCurrency()) return null;
      return row.id;
    });
  }

  const usdId = await resolveOdooCurrencyId(settlementCurrency());
  return cacheRemember(`odoo:pricelist:usd:${config.companyId}`, async () => {
    const rows = await odooTestCopy<Array<{ id: number }>>("product.pricelist", "search_read", {
      domain: [
        ["active", "=", true],
        ["currency_id", "=", usdId],
        "|",
        ["company_id", "=", false],
        ["company_id", "=", config.companyId],
      ],
      fields: ["id"],
      limit: 1,
      order: "id asc",
    });
    return rows[0]?.id ?? null;
  });
}

/** Vals to stamp USD currency (+ optional pricelist) on Academy sale.order creates. */
export async function academyUsdOrderVals(extra: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const currencyId = await resolveOdooCurrencyId(settlementCurrency());
  const pricelistId = await resolveUsdPricelistId();
  return {
    currency_id: currencyId,
    ...(pricelistId ? { pricelist_id: pricelistId } : {}),
    ...extra,
  };
}
