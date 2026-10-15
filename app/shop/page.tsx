import Link from "next/link";
import { ShopFrame } from "./shop-frame";
import "./shop.css";

export const metadata = { title: "Shop | TNGO" };

export default function ShopPage() {
  return (
    <ShopFrame>
      <main className="merchShop">
        <p className="merchEyebrow">TNGO SHOP</p>
        <h1>Books &amp; merchandise.</h1>
        <p className="shopLede">Explore products published by your creators and instructors, or browse the book catalog.</p>
        <p className="merchNotice">Checkout is being connected. You can review available products and save a cart. No payment is collected.</p>
        <nav className="shopRows" aria-label="Shop">
          <Link className="shopRow" href="/shop/books"><span className="shopDot" aria-hidden="true" />Browse books</Link>
          <Link className="shopRow" href="/shop/cart"><span className="shopDot" aria-hidden="true" />Your cart</Link>
        </nav>
      </main>
    </ShopFrame>
  );
}
