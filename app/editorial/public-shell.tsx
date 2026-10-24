import Link from "next/link";
import { AgeGateBoundary } from "../age-gate";
import "./editorial.css";
export const PUBLIC_NAV = [
  ["Home", "/"],
  ["Watch", "/watch"],
  ["Brands", "/brands"],
  ["Academy", "/academy"],
  ["News", "/news"],
] as const;
/** Device-native Foundations Header. */
export function EditorialHeader({ active = "News" }: { active?: string }) {
  return (
    <>
      <link
        rel="preload"
        href="/fonts/PlusJakartaSans-Variable.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <AgeGateBoundary />
      <header className="edHeader">
        <Link
          prefetch={false}
          className="edWordmark"
          href="/"
          aria-label="TNGO home"
        >
          <img
            src="/branding/tngo-white.png"
            alt="TNGO"
            width="80"
            height="60"
          />
        </Link>
        <nav aria-label="Primary navigation">
          {PUBLIC_NAV.map(([name, href]) => (
            <Link
              prefetch={false}
              key={href}
              href={href}
              aria-current={name === active ? "page" : undefined}
            >
              {name}
            </Link>
          ))}
        </nav>
        <Link
          prefetch={false}
          className="edSearch"
          href="/brands#brand-search"
          aria-label="Search"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
          >
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        </Link>
        <div className="edAccount">
          <Link prefetch={false} className="edButton edOutline" href="/sign-in">
            Sign in
          </Link>
          <Link prefetch={false} className="edButton" href="/sign-up">
            Join TNGO
          </Link>
        </div>
      </header>
    </>
  );
}
export function EditorialFooter({ home = false }: { home?: boolean }) {
  return (
    <footer className="edFooter">
      {home ? (
        <nav aria-label="Legal">
          <Link prefetch={false} href="/legal/terms">
            Terms
          </Link>
          <Link prefetch={false} href="/legal/privacy">
            Privacy
          </Link>
          <Link prefetch={false} href="/advertise">
            Contact
          </Link>
          <span>© TNGO</span>
        </nav>
      ) : (
        <nav aria-label="Footer">
          {PUBLIC_NAV.map(([name, href]) => (
            <Link prefetch={false} key={href} href={href}>
              {name}
            </Link>
          ))}
        </nav>
      )}
    </footer>
  );
}
export function RowHeading({
  title,
  href,
  children,
}: {
  title: string;
  href: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="edRowHead">
      <div>
        <h2>{title}</h2>
        {children}
      </div>
      <Link prefetch={false} href={href} aria-label={`More ${title}`}>
        More
      </Link>
    </header>
  );
}
