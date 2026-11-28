import { notFound } from "next/navigation";
import { ShopShell } from "../shop-shell";
import { ShopApp } from "../shop-app";
import { ShopError, shopProduct } from "../../../lib/server/shop";
import { getCustomerUser } from "../../customer-auth";

export const metadata = { title: "Product | TNGO TV" };

export default async function ProductPage({ params }: { params: Promise<{ product: string }> }) {
  const { product: slug } = await params;
  const [product, user] = await Promise.all([
    shopProduct(slug).catch((error) => {
      if (error instanceof ShopError && error.status === 404) notFound();
      throw error;
    }),
    getCustomerUser(),
  ]);
  return (
    <ShopShell>
      <ShopApp mode="product" id={slug} initialProduct={product} viewer={user?.accountUserId} />
    </ShopShell>
  );
}
