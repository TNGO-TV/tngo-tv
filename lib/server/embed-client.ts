import { AsyncLocalStorage } from "node:async_hooks";
import type { ProductMoment } from "../domain/product-moment";

type EmbedMedia = {
  title: string;
  channel: string;
  source?: string;
  moments: Promise<ProductMoment[]>;
};

// Set only while the Worker renders an authorized iframe document or its own RSC follow-up.
export const embedRequest = new AsyncLocalStorage<{
  client: EmbedClient;
  media?: Promise<EmbedMedia | null>;
}>();

export const EMBED_REFUSAL_MESSAGE = "This video isn't available here.";

export type EmbedClient = {
  channelId: string;
  origin: string;
  storeOrigin?: string;
  zinzanKeySetting?: string;
  /** The client's name and its logo, served by TNGO under /branding/clients/, shown in the skin. */
  name?: string;
  logo?: string;
};

const CLIENT_LOGO = /^\/branding\/clients\/[a-z0-9-]{1,80}\.(?:webp|png|svg)$/;

function registered(settings: string | undefined, key: string, origin: string) {
  if (!settings || !/^[\w-]{1,120}$/.test(key)) return null;
  try {
    const registry = JSON.parse(settings);
    const entry = Object.hasOwn(registry, key) && registry[key];
    if (
      !origin.startsWith("https://") ||
      origin.includes("*") ||
      !Array.isArray(entry?.origins) ||
      !entry.origins.includes(origin) ||
      typeof entry.channelId !== "string" ||
      !entry.channelId
    )
      return null;
    return {
      channelId: entry.channelId,
      origin,
      storeOrigin: entry.storeOrigin,
      zinzanKeySetting: entry.zinzanKeySetting,
      ...(typeof entry.name === "string" && entry.name.trim()
        ? { name: entry.name.trim().slice(0, 80) }
        : {}),
      ...(typeof entry.logo === "string" && CLIENT_LOGO.test(entry.logo)
        ? { logo: entry.logo }
        : {}),
    } as EmbedClient;
  } catch {
    return null;
  }
}

/** The iframe document: the brand site that frames it must be registered for this key. */
export function embedClient(
  settings: string | undefined,
  key: string,
  headers: Headers,
): EmbedClient | null {
  if (headers.get("sec-fetch-dest") !== "iframe") return null;
  try {
    const origin = new URL(headers.get("referer") ?? "").origin;
    const requestOrigin = headers.get("origin");
    if (requestOrigin && requestOrigin !== origin) return null;
    return registered(settings, key, origin);
  } catch {
    return null;
  }
}

/**
 * The player's own RSC request after it loads: same-origin, from that exact embed document. The
 * framing site was checked when the document loaded; the registry's first origin speaks for it.
 */
export function embedFollowUp(
  settings: string | undefined,
  key: string,
  video: string,
  request: Request,
): EmbedClient | null {
  const headers = request.headers;
  if (headers.get("sec-fetch-site") !== "same-origin" || headers.get("sec-fetch-dest") !== "empty")
    return null;
  try {
    const own = new URL(request.url).origin;
    const referer = new URL(headers.get("referer") ?? "");
    if (referer.origin !== own || referer.pathname.replace(/\/$/, "") !== `/embed/${key}/${video}`)
      return null;
    const first: unknown = JSON.parse(settings ?? "{}")?.[key]?.origins?.[0];
    return typeof first === "string" ? registered(settings, key, first) : null;
  } catch {
    return null;
  }
}
