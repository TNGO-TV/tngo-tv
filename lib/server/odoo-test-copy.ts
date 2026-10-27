import {odooEnabled,requireOdooEnabled} from './odoo-enabled';
import { env } from "cloudflare:workers";
import { academyOdooAllowLive, academyOdooTarget, getAcademyOdooConfig } from "./odoo/config";

/** Pinned TEST copy only. Never points at live tngo-tv.odoo.com by default. */
export const ODOO_TEST_HOST = "tngo-tv-test-12102026.odoo.com";
export const ODOO_TEST_ORIGIN = `https://${ODOO_TEST_HOST}`;
export const ODOO_TEST_DB = "tngo-tv-test-12102026";
export const ODOO_TEST_UUID = "6321c716-9d7d-4ff7-beaa-c5753b20bdae";

export class OdooTestCopyError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 503,
  ) {
    super(message);
    this.name = "OdooTestCopyError";
  }
}

function apiKey(): string {
  const key = env.ODOO_TEST_COPY_API_KEY?.trim() ?? "";
  if (!key) throw new OdooTestCopyError("ODOO_TEST_COPY_UNAVAILABLE", "Academy catalogue is unavailable.", 503);
  return key;
}

export function odooTestCopyConfigured(): boolean {
  return odooEnabled() && Boolean(env.ODOO_TEST_COPY_API_KEY?.trim());
}

function assertPinned(url: URL, configHost: string) {
  if (url.protocol !== "https:") {
    throw new OdooTestCopyError("ODOO_ORIGIN_INVALID", "Refusing non-HTTPS Academy host.", 500);
  }
  if (url.hostname === "tngo-tv.odoo.com" && (academyOdooTarget() !== "live" || !academyOdooAllowLive())) {
    throw new OdooTestCopyError("ODOO_ORIGIN_INVALID", "Refusing live Academy host.", 500);
  }
  if (url.host !== configHost) {
    throw new OdooTestCopyError("ODOO_ORIGIN_INVALID", "Refusing non-configured Academy host.", 500);
  }
}

let uuidChecked = false;

export async function odooTestCopy<T = unknown>(
  model: string,
  method: string,
  body: Record<string, unknown> = {},
  options: { timeoutMs?: number } = {},
): Promise<T> {
  requireOdooEnabled();
  const config = getAcademyOdooConfig();
  if (config.target === "live" && !academyOdooAllowLive()) {
    throw new OdooTestCopyError("ODOO_ORIGIN_INVALID", "Live Academy target refused.", 500);
  }
  const key = apiKey();
  const url = new URL(`/json/2/${model}/${method}`, config.origin);
  assertPinned(url, config.host);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), options.timeoutMs ?? 30000);
  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "manual",
      signal: ctrl.signal,
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        "x-odoo-database": config.database,
      },
      body: JSON.stringify({
        context: {
          allowed_company_ids: [config.companyId],
          website_id: config.websiteId,
          mail_create_nosubscribe: true,
          mail_create_nolog: true,
          tracking_disable: true,
        },
        ...body,
      }),
    });
    if (response.status >= 300 && response.status < 400) {
      throw new OdooTestCopyError("ODOO_ORIGIN_INVALID", "Refusing redirected Academy host.", 500);
    }
    const text = await response.text();
    if (!response.ok) {
      let detail = text.slice(0, 160);
      try {
        detail = String((JSON.parse(text) as { message?: string }).message ?? detail);
      } catch {
        /* raw */
      }
      throw new OdooTestCopyError(
        "ODOO_REQUEST_FAILED",
        `${model}.${method} failed: ${detail}`,
        response.status >= 500 ? 503 : response.status,
      );
    }
    return (text ? JSON.parse(text) : null) as T;
  } catch (error) {
    if (error instanceof OdooTestCopyError) throw error;
    const detail = error instanceof Error ? error.message.slice(0, 180) : "unknown";
    throw new OdooTestCopyError(
      "ODOO_REQUEST_FAILED",
      `Academy catalogue is temporarily unavailable (${detail}).`,
      503,
    );
  } finally {
    clearTimeout(timer);
  }
}

/** One UUID check per isolate; refuses to proceed on mismatch. */
export async function assertOdooTestCopyDb() {
  if (uuidChecked) return;
  requireOdooEnabled();
  const config = getAcademyOdooConfig();
  if (config.target !== "test") {
    // Live path would need its own UUID env; refused unless explicitly allowed above.
    if (!academyOdooAllowLive()) {
      throw new OdooTestCopyError("ODOO_ORIGIN_INVALID", "Live Academy target refused.", 500);
    }
  }
  const uuid = await odooTestCopy<string>("ir.config_parameter", "get_param", { key: "database.uuid" });
  if (config.target === "test" && uuid !== ODOO_TEST_UUID) {
    throw new OdooTestCopyError("ODOO_ORIGIN_INVALID", "Unexpected Academy database.", 500);
  }
  if (config.target === "live" && config.uuid && uuid !== config.uuid) {
    throw new OdooTestCopyError("ODOO_ORIGIN_INVALID", "Unexpected Academy database.", 500);
  }
  uuidChecked = true;
}
