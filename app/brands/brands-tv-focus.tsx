"use client";
import { useEffect } from "react";

/** Directional focus for the existing Brands TV layout, without playback behavior. */
export function BrandsTvFocus() {
  useEffect(() => {
    function restoreEntry() {
      if (!matchMedia("(min-width:1800px)").matches || document.querySelector("dialog[open]")) return;
      if (document.activeElement === document.body || document.activeElement === document.documentElement) {
        document.querySelector<HTMLElement>(".brandsHeader--channel .brandsHome")?.focus({ preventScroll: true });
      }
    }
    const observer = new MutationObserver(restoreEntry);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    const entryFrame = requestAnimationFrame(restoreEntry);
    function handle(event: KeyboardEvent) {
      if (!matchMedia("(min-width:1800px)").matches || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || document.querySelector("dialog[open]")) return;
      const current = document.activeElement;
      if (!(current instanceof HTMLElement) || current.matches("input,select,textarea,[contenteditable=true]") || current.closest(".brandPlaybackSurface")) return;
      const scope = ".brandsHeader--channel, .brandBaselineChannel, .brandsFooter";
      if (!current.closest(scope)) return;
      if (event.key === "Escape" || event.key === "BrowserBack") {
        const hero = document.querySelector<HTMLElement>(".brandBaselineActions .brandPrimaryAction");
        if (hero && hero !== current) { event.preventDefault(); hero.focus(); hero.scrollIntoView({ block: "center" }); }
        return;
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
      const direction = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      const origin = current.getBoundingClientRect();
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(".brandsHeader--channel a[href], .brandBaselineChannel a[href], .brandBaselineChannel button:not(:disabled), .brandBaselineChannel [data-brand-focus], .brandsFooter a[href]"))
        .filter(node => node.tabIndex>=0 && node !== current && node.getClientRects().length && !node.closest("[hidden], [inert]"))
        .map(node => ({ node, rect: node.getBoundingClientRect() }))
        .map(item => {
          const dx = item.rect.left + item.rect.width / 2 - origin.left - origin.width / 2;
          const dy = item.rect.top + item.rect.height / 2 - origin.top - origin.height / 2;
          return { ...item, primary: horizontal ? dx : dy, secondary: horizontal ? dy : dx };
        })
        .filter(item => item.primary * direction > 2)
        .sort((a, b) => Math.abs(a.primary) + Math.abs(a.secondary) * 4 - Math.abs(b.primary) - Math.abs(b.secondary) * 4);
      if (candidates[0]) { event.preventDefault(); candidates[0].node.focus(); candidates[0].node.scrollIntoView({ block: "nearest", inline: "nearest" }); }
    }
    document.addEventListener("keydown", handle);
    return () => { document.removeEventListener("keydown", handle); observer.disconnect(); cancelAnimationFrame(entryFrame); };
  }, []);
  return null;
}
