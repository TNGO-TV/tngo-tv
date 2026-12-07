import Link from "next/link";
import type { ReactNode } from "react";
import { ShopHeader } from "./shop-header";
import { TvFocus } from "../watch/tv-focus";
import "./shop.css";
export function ShopShell({ children, studio = false }: { children: ReactNode; studio?: boolean }) {
  return (
    <div id="shop-root" className="shopShell" data-studio={studio ? "true" : undefined}>
      {!studio ? <ShopHeader /> : null}
      {children}
      {!studio ? (
        <nav className="shopBottom" aria-label="Primary navigation">
          {[
            ["/", "Home"],
            ["/watch", "Watch"],
            ["/brands", "Brands"],
            ["/academy", "Academy"],
            ["/news", "News"],
            ["/account", "Account"],
          ].map(([href, label]) => (
            <Link prefetch={false} key={href} data-tv-focus="" href={href}>
              <span
                aria-hidden="true"
                style={{ maskImage: `url(/branding/foundations/${label.toLowerCase()}.png)` }}
              />
              {label}
            </Link>
          ))}
        </nav>
      ) : null}
      <TvFocus rootId="shop-root" />
    </div>
  );
}
