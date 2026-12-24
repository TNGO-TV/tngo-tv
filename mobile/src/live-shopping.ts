import { AppError } from "./contracts.ts";
import { localPath, object, realTitle, siteImage, text } from "./site-data.ts";
import type { createTransport } from "./transport.ts";

/** What the app shows of a product. An offer is there only when the site says it may be sold here:
 * Apple and Google refuse apps that help sell guns or ammunition. */
export type AppProduct = {
  id: string;
  name: string;
  brand: string;
  summary: string;
  image: string | null;
  imageAlt: string;
  offer: {
    priceMinor: number;
    regularPriceMinor?: number;
    currency: string;
    stock: number;
    href: string;
  } | null;
};
export type AppShow = {
  id: string;
  title: string;
  host: string;
  brand: string;
  startsAt: string;
  image: string | null;
};
export type AppMessage = { id: string; name: string; text: string; host: boolean };
export type AppLiveShow = AppShow & {
  products: AppProduct[];
  currentProductId: string | null;
  messages: AppMessage[];
};
export type AppPastShow = AppShow & { durationMs?: number; productCount: number };
export type AppFilm = {
  id: string;
  title: string;
  brand: string;
  poster: string | null;
  durationMs?: number;
  /** The product in the film, in words only. */
  about: string;
};
export type AppChannel = {
  live: AppLiveShow | null;
  schedule: AppShow[];
  past: AppPastShow[];
  films: AppFilm[];
};

const channelPath = "/api/v1/live-shopping";
const id = /^[A-Za-z0-9_-]{1,80}$/;
const list = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw new AppError("INVALID_RESPONSE");
  return value;
};
const amount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const duration = (value: unknown) => (amount(value) ? { durationMs: value } : {});

function show(value: unknown): AppShow | null {
  const item = object(value);
  if (!id.test(text(item.id)) || !realTitle(item.title)) return null;
  return {
    id: text(item.id),
    title: text(item.title),
    host: text(item.host),
    brand: text(item.brand),
    startsAt: text(item.startsAt),
    image: siteImage(item.image),
  };
}
function product(value: unknown): AppProduct[] {
  const item = object(value);
  if (!text(item.id) || !text(item.name)) return [];
  const href = localPath(item.href);
  const sold =
    item.inApp === true &&
    item.requiresFfl === false &&
    amount(item.priceMinor) &&
    /^[A-Z]{3}$/.test(text(item.currency)) &&
    href?.startsWith("/shop/");
  return [
    {
      id: text(item.id),
      name: text(item.name),
      brand: text(item.brand),
      summary: text(item.summary),
      image: siteImage(item.image),
      imageAlt: text(item.imageAlt) || text(item.name),
      offer: sold
        ? {
            priceMinor: item.priceMinor as number,
            ...(amount(item.regularPriceMinor)
              ? { regularPriceMinor: item.regularPriceMinor }
              : {}),
            currency: text(item.currency),
            stock: amount(item.stock) ? item.stock : 0,
            href: href!,
          }
        : null,
    },
  ];
}
function message(value: unknown): AppMessage {
  const item = object(value);
  if (!text(item.id)) throw new AppError("INVALID_RESPONSE");
  return {
    id: text(item.id),
    name: text(item.name),
    text: text(item.text),
    host: item.host === true,
  };
}
function live(value: unknown): AppLiveShow | null {
  if (value === null || value === undefined) return null;
  const summary = show(value);
  if (!summary) return null;
  const item = object(value);
  return {
    ...summary,
    products: list(item.products).flatMap(product),
    currentProductId: text(item.currentProductId) || null,
    messages: list(item.messages).map(message),
  };
}
const past = (value: unknown): AppPastShow[] => {
  const summary = show(value);
  if (!summary) return [];
  const item = object(value);
  return [
    {
      ...summary,
      ...duration(item.durationMs),
      productCount: amount(item.productCount) ? item.productCount : 0,
    },
  ];
};

export function parseChannel(value: unknown): AppChannel {
  const body = object(value);
  return {
    live: live(body.live),
    schedule: list(body.schedule).flatMap((item) => show(item) ?? []),
    past: list(body.past).flatMap(past),
    films: list(body.films).flatMap((entry) => {
      const item = object(entry);
      if (!id.test(text(item.id)) || !realTitle(item.title)) return [];
      return [
        {
          id: text(item.id),
          title: text(item.title),
          brand: text(item.brand),
          poster: siteImage(item.poster),
          ...duration(item.durationMs),
          about: item.product ? text(object(item.product).summary) : "",
        },
      ];
    }),
  };
}
export const parseLive = (value: unknown) => live(object(value).live);
export const parseSentMessage = (value: unknown) => message(object(value).message);

/** One show by its id: on air now, or its recording with the products that were in it. */
export function parseShow(value: unknown) {
  const body = object(value);
  if (body.live) return { live: live(body.live), past: null };
  const [recording] = body.past ? past(body.past) : [];
  if (!recording) throw new AppError("NOT_FOUND");
  return {
    live: null,
    past: { ...recording, products: list(object(body.past).products).flatMap(product) },
  };
}

export function showPath(showId: string, part = "") {
  if (!id.test(showId)) throw new AppError("INVALID_RESPONSE");
  return `${channelPath}/shows/${showId}${part}`;
}
export function liveShoppingPath(path: string, write: boolean, method: string) {
  if (write)
    return (
      method === "POST" &&
      /^\/api\/v1\/live-shopping\/shows\/[\w-]{1,80}\/messages(?:\/[\w-]{1,80}\/report)?$/.test(
        path,
      )
    );
  return (
    path === channelPath ||
    /^\/api\/v1\/live-shopping\/shows\/[\w-]{1,80}(?:\/playback)?$/.test(path)
  );
}

/** What the channel shows next: the show again while it is on, otherwise the whole channel. */
export async function nextChannel(
  api: Pick<ReturnType<typeof createTransport>, "request">,
  now: AppChannel | undefined,
  signal: AbortSignal,
): Promise<AppChannel> {
  const options = { signal, auth: "optional" as const };
  const on = now?.live;
  if (on) {
    const again = await api.request(showPath(on.id), parseLive, options);
    if (again) return { ...now, live: again };
  }
  const channel = await api.request(channelPath, parseChannel, options);
  // The site's shared copy can still name the show that has just ended.
  return on && channel.live?.id === on.id ? { ...channel, live: null } : channel;
}
