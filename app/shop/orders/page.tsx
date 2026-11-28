import { ShopShell } from "../shop-shell";
import { ShopApp } from "../shop-app";
export const metadata = { title: "Orders | TNGO TV" };
export default function OrdersPage() {
  return (
    <ShopShell>
      <ShopApp mode="orders" />
    </ShopShell>
  );
}
