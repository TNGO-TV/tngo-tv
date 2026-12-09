"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import "./legal.css";

/** The one site footer, under every page except Social (an app screen). */
export function PolicyFooter() {
  const pathname = usePathname();
  if (pathname === "/social" || pathname?.startsWith("/social/")) return null;
  return (
    <footer className="legalFooter">
      <p className="legalFooterBrand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/branding/tngo-white-160.webp" alt="TNGO" width={72} height={28} />
        <span>© 2026 TNGO TV · 18+</span>
      </p>
      <nav aria-label="Website policies">
        <Link prefetch={false} href="/legal/terms">
          Terms
        </Link>
        <Link prefetch={false} href="/legal/privacy">
          Privacy &amp; Cookies
        </Link>
        <Link prefetch={false} href="/legal/community">
          Community &amp; Content
        </Link>
        <Link prefetch={false} href="/legal/copyright">
          Copyright &amp; Reporting
        </Link>
        <Link prefetch={false} href="/legal/creators">
          Creator / Channel Agreement
        </Link>
        <Link prefetch={false} href="/legal">
          All policies
        </Link>
        <Link prefetch={false} href="/enquire">
          Contact
        </Link>
      </nav>
    </footer>
  );
}
