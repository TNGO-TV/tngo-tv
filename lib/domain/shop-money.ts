/** Formats a price in minor units. Plain module: safe for server and client components. */
export const shopMoney = (minor: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);
