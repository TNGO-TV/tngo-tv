import type { ReactNode } from "react";
import { TvFocus } from "../watch/tv-focus";
import "./shop.css";
export function ShopShell({ children, studio = false }: { children: ReactNode; studio?: boolean }) {
  return (
    <div id="shop-root" className="shopShell" data-studio={studio ? "true" : undefined}>
      {children}
      <TvFocus rootId="shop-root" />
    </div>
  );
}
