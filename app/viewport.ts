/** The approved frames come in three widths: phone (≤700px), desktop and TV (≥1920px).
 *
 * Phones inflate `window.innerWidth` to the width of whatever was drawn first: if the desktop
 * frame (1440px) arrives before the phone frame is chosen, a phone reports 1440 and would keep
 * the desktop frame. `documentElement.clientWidth` is the real layout width; on desktops it is
 * only smaller than `innerWidth` by the scrollbar, so the media-query width (innerWidth) is kept
 * there. */
export type ViewportDevice = "phone" | "desktop" | "tv";

export function viewportWidth(): number {
  const inner = window.innerWidth, client = document.documentElement.clientWidth;
  return client > 0 && inner > client + 40 ? client : inner;
}
export function deviceForWidth(width: number): ViewportDevice {
  return width <= 700 ? "phone" : width >= 1920 ? "tv" : "desktop";
}
export function viewportDevice(): ViewportDevice { return deviceForWidth(viewportWidth()); }
export function subscribeViewport(update: () => void) {
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
  return () => { window.removeEventListener("resize", update); window.removeEventListener("orientationchange", update); };
}
/** The frame width the server draws first for a device hint. */
export const hintWidth: Record<ViewportDevice, number> = { phone: 390, desktop: 1440, tv: 1920 };

/** A first guess from the request, so phones get the phone frame in the first HTML. */
export function deviceFromRequest(headers: { get(name: string): string | null }): ViewportDevice {
  const mobile = headers.get("sec-ch-ua-mobile");
  if (mobile === "?1") return "phone";
  const agent = headers.get("user-agent") ?? "";
  if (/iPad|Tablet/i.test(agent) || (/Android/i.test(agent) && !/Mobile/i.test(agent))) return "desktop";
  if (/iPhone|iPod|Android.*Mobile|Mobile Safari|Windows Phone|Opera Mini|IEMobile|Mobi/i.test(agent)) return "phone";
  return "desktop";
}
