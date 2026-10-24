"use client";
import { useEffect } from "react";
import { TvFocus } from "../watch/tv-focus";
/** The same spatial keyboard navigation as Watch, scoped to these public pages. */
export function EditorialTvNavigation() {
  useEffect(() => {
    const screen = window.matchMedia("(min-width:1600px)");
    const update = () =>
      document
        .querySelectorAll<HTMLElement>(
          "#ed-surface a[href],#ed-surface button:not(:disabled)",
        )
        .forEach((node) => {
          if (screen.matches) node.setAttribute("data-tv-focus", "");
          else node.removeAttribute("data-tv-focus");
        });
    update();
    screen.addEventListener("change", update);
    return () => screen.removeEventListener("change", update);
  }, []);
  return <TvFocus rootId="ed-surface" />;
}
