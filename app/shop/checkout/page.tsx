import type { Metadata } from "next";
import { ShopShell } from "../shop-shell";
import { CheckoutClient } from "./checkout-client";

export const metadata: Metadata = {
  title: "Checkout | TNGO Store",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function ShopCheckoutPage() {
  return (
    <ShopShell>
      <CheckoutClient />
    </ShopShell>
  );
}
