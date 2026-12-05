import { sectionHosts } from "./section-urls";

/** These pages use ordinary links and first-party APIs even when the viewer is signed in. */
export function publicBrowsingPage(
  path: string,
  origin = typeof window === "undefined" ? "" : window.location.origin,
) {
  // The Worker renders the prefixed route, while the browser sees the short URL.
  // Both must choose the same account provider during hydration.
  const section = origin && sectionHosts.get(origin);
  if (section && path !== section && !path.startsWith(section + "/"))
    path = section + (path === "/" ? "" : path);
  if (
    [
      "/",
      "/advertise",
      "/brand-channel-guide",
      "/businesses",
      "/enquire",
      "/install",
      "/instructors",
      "/search",
      "/shooting-sports",
      "/viewers",
    ].includes(path) ||
    /^\/(?:news|calendar|brands|legal|watch)(?:\/|$)/.test(path)
  )
    return true;
  if (/^\/(?:businesses|instructors)\/[^/]+$/.test(path)) return path !== "/instructors/book";
  if (/^\/(?:shop|creators)(?:\/[^/]+)?$/.test(path)) {
    return !["/shop/cart", "/shop/orders", "/creators/sign-up", "/creators/onboarding"].includes(
      path,
    );
  }
  if (/^\/academy\/teach\/onboarding\/[a-z-]+$/.test(path)) return true;
  return /^\/academy(?:$|\/(?:courses|upcoming)\/|\/(?:advanced-skills|firearms-101|gunsmith|skills-and-training|sport-shooting)$)/.test(
    path,
  );
}
