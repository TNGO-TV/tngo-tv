/** These pages use ordinary links and first-party APIs even when the viewer is signed in. */
export function publicBrowsingPage(path: string) {
  if (
    [
      "/",
      "/advertise",
      "/brand-channel-guide",
      "/businesses",
      "/contact",
      "/enquire",
      "/install",
      "/instructors",
      "/live",
      "/live-shopping",
      "/search",
      "/shooting-sports",
      "/social",
      "/viewers",
    ].includes(path) ||
    /^\/(?:news|calendar|brands|legal|watch)(?:\/|$)/.test(path)
  )
    return true;
  if (/^\/(?:businesses|instructors)\/[^/]+$/.test(path)) return path !== "/instructors/book";
  if (/^\/live-shopping\/[^/]+$/.test(path)) return true;
  if (/^\/shop\/collections\/[^/]+$/.test(path)) return true;
  if (/^\/(?:shop|creators)(?:\/[^/]+)?$/.test(path)) {
    return ![
      "/shop/cart",
      "/shop/checkout",
      "/shop/orders",
      "/shop/cms",
      "/creators/sign-up",
      "/creators/onboarding",
    ].includes(path);
  }
  if (/^\/academy\/teach\/onboarding\/[a-z-]+$/.test(path)) return true;
  return /^\/academy(?:$|\/(?:courses|upcoming)\/|\/(?:advanced-skills|firearms-101|gunsmith|skills-and-training|sport-shooting)$)/.test(
    path,
  );
}
