import { requireCustomerUser } from "../../customer-auth";
import { ShopShell } from "../../shop/shop-shell";
import { ShopApp } from "../../shop/shop-app";
export const dynamic = "force-dynamic";
export const metadata = { title: "Orders | TNGO TV" };
export default async function AccountOrdersPage() {
  await requireCustomerUser("/account/orders");
  return (
    <ShopShell>
      <ShopApp mode="orders" inAccount />
    </ShopShell>
  );
}
