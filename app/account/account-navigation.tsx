"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export function AccountNavigation() {
  const pathname = usePathname();
  return (
    <nav className="execNavigation" aria-label="Account areas">
      <p>YOUR ACCOUNT</p>
      {[
        ["Overview", "/account"],
        ["My learning", "/academy/library"],
        ["Bunker", "/social/bunker"],
        ["Settings", "/account/settings"],
        ["Orders", "/account/orders"],
        ["Billing & membership", "/account/billing"],
        ["Community profile", "/account/community"],
      ].map(([label, href]) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
      <p>BILLING &amp; BOOKINGS</p>
      {[
        ["Invoices", "/account/invoices"],
        ["Bookings", "/account/bookings"],
        ["Advertising", "/account/advertising"],
      ].map(([label, href]) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
