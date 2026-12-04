import { env } from "cloudflare:workers";
import type { ProductMoment } from "../domain/product-moment";
import type { EmbedClient } from "./embed-client";

function httpsUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 4096) return null;
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password ? url : null;
}

export async function confirmedMoments(
  video: string,
  client: EmbedClient,
): Promise<ProductMoment[]> {
  if (
    env.TNGO_ZINZAN_ENABLED !== "true" ||
    !client.storeOrigin ||
    !client.zinzanKeySetting ||
    !/^ZINZAN_[A-Z0-9_]+_KEY$/.test(client.zinzanKeySetting)
  )
    return [];
  const key = (env as unknown as Record<string, unknown>)[client.zinzanKeySetting];
  const base = httpsUrl(env.ZINZAN_TIMELINE_URL);
  if (!base || typeof key !== "string" || !key) return [];
  try {
    const url = new URL(base);
    url.pathname = url.pathname.replace(/\/$/, "") + "/v1/zinzan/timeline";
    url.search = new URLSearchParams({ video }).toString();
    const response = await fetch(url, {
      headers: { "X-Zinzan-Key": key, Origin: client.origin, Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as {
      video_id?: unknown;
      version?: unknown;
      moments?: unknown;
    } | null;
    if (
      body?.video_id !== video ||
      typeof body.version !== "string" ||
      !Array.isArray(body.moments)
    )
      return [];
    const moments: ProductMoment[] = [];
    const seen = new Set<string>();
    for (const moment of body.moments) {
      const product = moment?.product;
      const cart = httpsUrl(moment?.add_to_cart_url);
      if (
        !cart ||
        cart.origin !== client.storeOrigin ||
        typeof moment.id !== "string" ||
        !moment.id ||
        seen.has(moment.id) ||
        !Number.isSafeInteger(moment.start_ms) ||
        !Number.isSafeInteger(moment.end_ms) ||
        moment.start_ms < 0 ||
        moment.end_ms <= moment.start_ms ||
        typeof product?.sku !== "string" ||
        typeof product.name !== "string" ||
        !product.name.trim() ||
        typeof product.delivery !== "string" ||
        typeof product.price?.amount !== "string" ||
        !/^\d+(\.\d+)?$/.test(product.price.amount) ||
        !Number.isFinite(Number(product.price.amount)) ||
        typeof product.price.currency !== "string" ||
        !/^[A-Z]{3}$/.test(product.price.currency)
      )
        continue;
      const detail = httpsUrl(product.detail_url);
      moments.push({
        id: moment.id,
        start_ms: moment.start_ms,
        end_ms: moment.end_ms,
        add_to_cart_url: cart.href,
        product: {
          sku: product.sku,
          name: product.name,
          delivery: product.delivery,
          price: { amount: product.price.amount, currency: product.price.currency },
          detail_url: detail?.href ?? null,
          image_url: httpsUrl(product.image_url)?.href ?? null,
        },
      });
      seen.add(moment.id);
    }
    return moments;
  } catch {
    return [];
  }
}
