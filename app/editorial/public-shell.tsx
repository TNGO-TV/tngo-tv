import Link from "../figma-layouts/visitor-navigation";
import { PublicImage } from "./public-image";
import { AgeGateBoundary } from "../age-gate";
import type { FigmaNodeIds } from "../home-sections/figma-node";
import "./editorial.css";
export const PUBLIC_NAV = [
  ["Home", "/"],
  ["Watch", "/watch"],
  ["Brands", "/brands"],
  ["Academy", "/academy"],
  ["News", "/news"],
] as const;
/** Device-native Foundations Header. */
export function EditorialHeader({
  active = "News",
  figma,
  frame,
}: {
  active?: string;
  figma?: FigmaNodeIds;
  frame?: React.ReactNode;
}) {
  if (frame !== undefined)
    return (
      <>
        <AgeGateBoundary />
        {frame}
      </>
    );
  const node = (phone: string, desktop: string, tv: string) =>
    figma
      ? {
          "data-figma-phone": phone,
          "data-figma-desktop": desktop,
          "data-figma-tv": tv,
        }
      : {};
  return (
    <>
      <AgeGateBoundary />
      <header
        className="edHeader"
        data-figma-phone={figma?.[0]}
        data-figma-desktop={figma?.[1]}
        data-figma-tv={figma?.[2]}
      >
        <Link
          prefetch={false}
          className="edWordmark"
          href="/"
          aria-label="TNGO home"
          {...node("I78:561;61:126", "I77:458;61:96", "I116:11872;73:3943")}
        >
          <PublicImage
            src="/branding/tngo-white.png"
            srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
            sizes="80px"
            alt="TNGO"
            width="80"
            height="60"
          />
        </Link>
        <nav aria-label="Primary navigation" {...node("", "I77:458;61:97", "I116:11872;73:3944")}>
          {PUBLIC_NAV.map(([name, href], index) => (
            <Link
              prefetch={false}
              key={href}
              href={href}
              aria-current={name === active ? "page" : undefined}
              {...node("", `I77:458;61:${98 + index * 3}`, `I116:11872;73:${3945 + index}`)}
            >
              {figma ? (
                <span
                  {...node(
                    "",
                    `I77:458;61:${98 + index * 3};60:${index === 0 ? 23 : 26}`,
                    `I116:11872;73:${3945 + index};60:${index === 0 ? 23 : 26}`,
                  )}
                >
                  {name}
                </span>
              ) : (
                name
              )}
            </Link>
          ))}
        </nav>
        <Link prefetch={false} className="edSearch" href="/search" aria-label="Search">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
            {...node("I78:561;61:127", "I77:458;61:114", "I116:11872;73:3951")}
          >
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        </Link>
        <div className="edAccount">
          <Link
            prefetch={false}
            className="edButton edOutline"
            href="/sign-in"
            {...node("", "I77:458;61:118", "I116:11872;73:3952")}
          >
            {figma ? (
              <span {...node("", "I77:458;61:118;60:17", "I116:11872;73:3952;60:17")}>Sign in</span>
            ) : (
              "Sign in"
            )}
          </Link>
          <Link
            prefetch={false}
            className="edButton"
            href="/sign-up"
            {...node("", "I77:458;61:120", "I116:11872;73:3953")}
          >
            {figma ? (
              <span {...node("", "I77:458;61:120;60:9", "I116:11872;73:3953;60:9")}>Join TNGO</span>
            ) : (
              "Join TNGO"
            )}
          </Link>
        </div>
      </header>
    </>
  );
}
export function EditorialFooter({
  home = false,
  figma,
  frame,
}: {
  home?: boolean;
  figma?: FigmaNodeIds;
  frame?: React.ReactNode;
}) {
  if (frame !== undefined) return <>{frame}</>;
  return (
    <footer
      className="edFooter"
      data-figma-phone={figma?.[0]}
      data-figma-desktop={figma?.[1]}
      data-figma-tv={figma?.[2]}
    >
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
