"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/watch", label: "Watch" },
  { href: "/academy", label: "Academy" },
  { href: "/news", label: "News" },
  { href: "/shop", label: "Shop" },
];

export function ShopFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const shopCurrent = pathname === "/shop" || pathname.startsWith("/shop/");

  return (
    <div className="shopFrame">
      <header className="shopBar">
        <Link className="shopBrand" href="/" aria-label="TNGO TV home">
          <img className="shopWordmark" src="/branding/tngo-white.png" alt="" width={1264} height={494} />
          <img className="shopMark" src="/branding/tngo-icon.png" alt="" width={261} height={493} />
        </Link>
        <button className="shopMenu" type="button" aria-expanded={menuOpen} aria-controls="shop-menu" onClick={() => setMenuOpen((open) => !open)}>
          Menu
        </button>
        <nav id="shop-menu" className={menuOpen ? "shopLinks isOpen" : "shopLinks"} aria-label="Primary">
          {links.map((link) => (
            <a key={link.href} href={link.href} aria-current={link.href === "/shop" && shopCurrent ? "page" : undefined} onClick={() => setMenuOpen(false)}>
              {link.label}
            </a>
          ))}
        </nav>
      </header>
      <div className="shopAccent" aria-hidden="true" />
      <div className="shopBody">{children}</div>
      <footer className="shopFoot">
        <p>Built for Freedom. Built for Independence. Built for Shooters.</p>
        <p>© 2026 TNGO TV · 18+</p>
      </footer>
    </div>
  );
}
