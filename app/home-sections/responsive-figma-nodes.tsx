"use client";

import { useEffect } from "react";

/** Keep annotations on the actual visible DOM nodes as the homepage device changes. */
export function ResponsiveFigmaNodes({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const phone = window.matchMedia("(max-width: 700px)");
    const tv = window.matchMedia("(min-width: 1920px)");
    const update = () => {
      const attribute = phone.matches
        ? "data-figma-phone"
        : tv.matches
          ? "data-figma-tv"
          : "data-figma-desktop";
      for (const node of [root, ...root.querySelectorAll<HTMLElement>("[data-figma-phone]")]) {
        const id = node.getAttribute(attribute);
        if (id && node.getClientRects().length) node.setAttribute("data-figma-node", id);
        else node.removeAttribute("data-figma-node");
      }
    };
    update();
    phone.addEventListener("change", update);
    tv.addEventListener("change", update);
    return () => {
      phone.removeEventListener("change", update);
      tv.removeEventListener("change", update);
      for (const node of [root, ...root.querySelectorAll<HTMLElement>("[data-figma-phone]")])
        node.removeAttribute("data-figma-node");
    };
  }, [rootId]);
  return null;
}
