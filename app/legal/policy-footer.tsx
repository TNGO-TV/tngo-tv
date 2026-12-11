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
      <div className="legalFooterTop">
        <p className="legalFooterBrand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/tngo-white-160.webp" alt="TNGO" width={72} height={28} />
          <span>© 2026 The Tactical Nation, Inc. (TNGO TV) · 18+</span>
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
            Creator / Brand Agreement
          </Link>
          <Link prefetch={false} href="/legal#billing-refunds">
            Billing &amp; Refunds
          </Link>
          <Link prefetch={false} href="/legal#regulated-commerce">
            ITAR / Regulated Commerce
          </Link>
          <Link prefetch={false} href="/legal#accessibility">
            Accessibility
          </Link>
          <Link prefetch={false} href="/legal">
            All Policies
          </Link>
          <Link prefetch={false} href="/enquire">
            Contact
          </Link>
        </nav>
      </div>
      <div className="legalFooterProp65" aria-label="Proposition 65 and Lead Warning">
        <span>
          <strong>⚠ PROP 65 WARNING:</strong> Cancer and Reproductive Harm —{" "}
          <a href="https://www.P65Warnings.ca.gov" target="_blank" rel="noopener noreferrer">
            www.P65Warnings.ca.gov
          </a>
          .{" "}
        </span>
        <span>
          <strong>LEAD WARNING:</strong> Discharging or cleaning firearms, or handling ammunition,
          may expose you to lead.{" "}
          <Link prefetch={false} href="/legal#prop-65">
            Read full warning
          </Link>
        </span>
      </div>
    </footer>
  );
}
