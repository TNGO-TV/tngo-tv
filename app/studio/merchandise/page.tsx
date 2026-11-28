import { ShopShell } from "../../shop/shop-shell";
import { MerchandiseApp } from "./merchandise-app";
export const metadata = { title: "Merchandise | TNGO TV" };
export default function MerchandisePage() {
  return (
    <ShopShell studio>
      <MerchandiseApp />
    </ShopShell>
  );
}
