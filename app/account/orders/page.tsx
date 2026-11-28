import { ShopShell } from "../../shop/shop-shell";
import { ShopApp } from "../../shop/shop-app";
export const metadata = { title: "Orders | TNGO TV" };
export default function AccountOrdersPage() {
  return (
    <ShopShell>
      <ShopApp mode="orders" inAccount />
    </ShopShell>
  );
}
