type Bag = { scope: string; items: { product_id: string; quantity: number }[] };

/** Puts one more of a product in the signed-in customer's bag. */
export async function addToBag(productId: string): Promise<"added" | "sign_in"> {
  const read = await fetch("/api/shop/cart", { cache: "no-store" });
  if (read.status === 401) return "sign_in";
  if (!read.ok) throw new Error("Could not add item to bag.");
  const bag = (await read.json()) as Bag;
  const held = bag.items.find((item) => item.product_id === productId)?.quantity ?? 0;
  const saved = await fetch("/api/shop/cart", {
    method: "PUT",
    headers: { "content-type": "application/json", "x-tngo-account-scope": bag.scope },
    body: JSON.stringify({ productId, quantity: held + 1 }),
  });
  if (saved.status === 401) return "sign_in";
  if (saved.status === 409) throw new Error("There are no more of these in stock.");
  if (!saved.ok) throw new Error("Could not add item to bag.");
  return "added";
}
