/** A product Zin.Zan follows through a film on the channel. */
export type ChannelProduct = {
  id: string;
  name: string;
  brand: string;
  summary: string;
  /** The film that shows it, and the brand's own page. */
  filmId: string;
  href: string;
  priceMinor: number;
  currency: string;
  /** Goes to a licensed dealer. The phone app shows these without a price or a buying link. */
  requiresFfl: boolean;
};

export type ChannelFilm = {
  id: string;
  title: string;
  brand: string;
  poster: string;
  durationMs?: number;
  product?: ChannelProduct;
};

/** A TNGO Store listing sold in a show. The price and the stock are the store's own. */
export type ShowProduct = {
  id: string;
  name: string;
  brand: string;
  summary: string;
  image: string | null;
  imageAlt: string;
  priceMinor: number;
  /** The store's regular price, when the listing sells for less. */
  regularPriceMinor?: number;
  currency: string;
  stock: number;
  requiresFfl: boolean;
  /** The phone app may show the price and a buying link. */
  inApp: boolean;
  href: string;
};

export type ShowSummary = {
  id: string;
  title: string;
  host: string;
  brand: string;
  startsAt: string;
  image: string;
};

export type PastShow = ShowSummary & { durationMs?: number; productCount: number };

export type ShowMessage = {
  id: string;
  name: string;
  text: string;
  host: boolean;
};

export type LiveShow = ShowSummary & {
  products: ShowProduct[];
  /** The product the host is showing now. */
  currentProductId: string | null;
  messages: ShowMessage[];
};

export type ShowProgramme = {
  live: LiveShow | null;
  schedule: ShowSummary[];
  past: PastShow[];
};

/** Apple refuses apps that help people buy guns or ammunition; Google also names some accessories,
 * such as large magazines and conversion parts. The words come from the store's own listing. */
export function soldInApp(listing: {
  requiresFfl: boolean;
  adultSignature: boolean;
  words: (string | null)[];
}) {
  return (
    !listing.requiresFfl &&
    !listing.adultSignature &&
    !/\b(?:ammo|ammunition|cartridges?|primers?|firearms?|pistols?|handguns?|receivers?|magazines?|mags?|drums?|suppressors?|silencers?|bump stocks?|binary triggers?|forced reset|auto sears?|switch(?:es)?|80%)(?!\w)/i.test(
      listing.words.filter(Boolean).join(" "),
    )
  );
}

export const SHOW_MESSAGE_MAX = 280;

/** "Thu, Jan 7, 8:00 PM ET": shows are announced in Eastern time, as US channels do. */
export function showTime(startsAt: string) {
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return "";
  const day = start.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "America/New_York",
  });
  const time = start.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
  return `${day}, ${time} ET`;
}

/** Why a chat message can't be sent, or null. Links are refused: they are how spam arrives. */
export function showMessageProblem(text: string) {
  if (!text) return "Write a message first.";
  if (text.length > SHOW_MESSAGE_MAX) return `Keep it under ${SHOW_MESSAGE_MAX} characters.`;
  if (
    /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|shop|store|xyz|ru|link|me)\b/i.test(text)
  )
    return "Links can't be sent in the show's chat.";
  return null;
}
