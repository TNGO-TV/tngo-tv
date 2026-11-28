import { ShopShell } from "../shop-shell";
import { ShopApp } from "../shop-app";
export const metadata = { title: "Cart | TNGO TV" };
export default function CartPage() {
  return (
    <ShopShell>
      <ShopApp mode="cart" />
    </ShopShell>
  );
}
