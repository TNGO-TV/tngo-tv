import Link from "next/link";
import { SiteHeader } from "../site-header";
import "./shop.css";
export const metadata={title:"Shop | TNGO"};
export default function ShopPage(){return <><SiteHeader/><main className="merchShop"><p className="merchEyebrow">TNGO SHOP</p><h1>Books &amp; merchandise.</h1><p>Explore products published by your creators and instructors, or browse the book catalog.</p><nav aria-label="Shop"><Link href="/shop/books">Browse books</Link><Link href="/shop/cart">Your cart</Link></nav><p className="merchNotice">Checkout is being connected. You can review available products and save a cart. No payment is collected.</p></main></>;}
