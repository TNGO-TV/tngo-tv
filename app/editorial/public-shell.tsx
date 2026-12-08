import Link from "../figma-layouts/visitor-navigation";
import type { FigmaNodeIds } from "../home-sections/figma-node";
import "./editorial.css";
export const PUBLIC_NAV = [
  ["Home", "/"],
  ["Watch", "/watch"],
  ["Brands", "/brands"],
  ["Academy", "/academy"],
  ["News", "/news"],
] as const;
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
