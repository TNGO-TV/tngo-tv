import { ShopShell } from "../../shop-shell";
import { ShopApp } from "../../shop-app";
export const metadata = { title: "Order | TNGO TV" };
export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return (
    <ShopShell>
      <ShopApp mode="order" id={orderId} />
    </ShopShell>
  );
}
