import { PublicAnchor } from "../figma-layouts/visitor-navigation";
import type { ReactNode } from "react";
import { FoundationsHeader } from "../foundations-header";
const destinations = [
  ["/", "Home"],
  ["/watch", "Watch"],
  ["/brands", "Brands"],
  ["/academy", "Academy"],
  ["/news", "News"],
  ["/account", "Account"],
] as const;
export function BrandsNavigation({ accountNavigation }: { accountNavigation?: ReactNode }) {
  return (
    <>
      <FoundationsHeader accountNavigation={accountNavigation} />
      <nav className="brandsBottomBar" aria-label="Primary navigation">
        {destinations.map(([href, name]) => (
          <PublicAnchor
            href={href}
            key={name}
            aria-current={name === "Brands" ? "page" : undefined}
            data-tv-focus=""
          >
            <span
              className="foundationsIcon"
              style={{ maskImage: `url(/branding/foundations/${name.toLowerCase()}.png)` }}
              aria-hidden="true"
            />
            {name}
          </PublicAnchor>
        ))}
      </nav>
    </>
  );
}
