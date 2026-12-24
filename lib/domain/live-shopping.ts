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
};

export type ChannelFilm = {
  id: string;
  title: string;
  brand: string;
  poster: string;
  durationMs?: number;
  product?: ChannelProduct;
};
