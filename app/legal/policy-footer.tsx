"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import "./legal.css";
export function PolicyFooter() {
  const pathname = usePathname();
  if (pathname === "/social" || pathname?.startsWith("/social/")) return null;
  return (
    <nav className="legalFooter" aria-label="Website policies">
      <Link href="/legal/terms">Terms</Link>
      <Link href="/legal/privacy">Privacy &amp; Cookies</Link>
      <Link href="/legal/community">Community &amp; Content</Link>
      <Link href="/legal/copyright">Copyright &amp; Reporting</Link>
      <Link href="/legal/creators">Creator / Channel Agreement</Link>
      <Link href="/legal">All policies</Link>
    </nav>
  );
}
