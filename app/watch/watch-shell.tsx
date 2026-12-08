import type { ReactNode } from "react";
import { TvFocus } from "./tv-focus";

/** Foundations geometry scoped to Watch. The site header above it comes from the root page frame. */
export function WatchShell({
  children,
  tv = false,
}: {
  children: ReactNode;
  tv?: boolean;
  current?: string;
}) {
  return (
    <div id="watch-root" className={`wx${tv ? " wxTv" : ""}`}>
      <link rel="preconnect" href="https://image.mux.com" />
      {children}
      <TvFocus rootId="watch-root" />
    </div>
  );
}
