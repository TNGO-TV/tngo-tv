import { AsyncLocalStorage } from "node:async_hooks";
import type { ProductMoment } from "../domain/product-moment";

type EmbedMedia = {
  title: string;
  channel: string;
  source?: string;
  moments: Promise<ProductMoment[]>;
};

// Set only while the Worker renders an authorized iframe document.
export const embedRequest = new AsyncLocalStorage<{ media?: Promise<EmbedMedia | null> }>();

export const EMBED_REFUSAL_MESSAGE = "This video isn't available here.";

export type EmbedClient = {
  channelId: string;
  origin: string;
  storeOrigin?: string;
  zinzanKeySetting?: string;
};

export function embedClient(
  settings: string | undefined,
  key: string,
  headers: Headers,
): EmbedClient | null {
  if (!settings || !/^[\w-]{1,120}$/.test(key) || headers.get("sec-fetch-dest") !== "iframe")
    return null;
  try {
    const origin = new URL(headers.get("referer") ?? "").origin;
    const requestOrigin = headers.get("origin");
    if (requestOrigin && requestOrigin !== origin) return null;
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
    };
  } catch {
    return null;
  }
}
