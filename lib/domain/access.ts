import { PAYWALL_ENFORCED } from "./paywall";
export { PAYWALL_ENFORCED };
export type RouteLevel =
  "visitor" | "signed_in" | "member_unverified" | "member" | "studio" | "machine";

type RouteRule = RouteLevel | ((path: string, read: boolean, method: string) => RouteLevel);
const publicRead: RouteRule = (_path, read) => (read ? "visitor" : "member_unverified");
const communityWrite: RouteRule = (_path, read) => (read ? "member_unverified" : "member");

function socialAccess(path: string, read: boolean, method: string): RouteLevel {
  if (method === "GET" && /^\/api\/social\/story-source\/[^/]+$/.test(path)) return "machine";
  const [, , , area, target, action] = path.split("/");
  if (area === "moderation") return "studio";
  if (
    !read &&
    ((["comments", "flares", "stories"].includes(area) && !target) ||
      (area === "messages" && target && !action) ||
      (area === "stories" && action === "publish") ||
      (area === "profiles" && action === "follow"))
  )
    return "member";
  return "member_unverified";
}

// Keys are App Router patterns. Handlers retain responsibility for studio roles and machine credentials.
// Free tier (owner, 6-7 Dec 2026): visitors browse the public pages, the Watch feed and Academy
// course pages and free lessons, on the website and in the app. Film playback routes are "visitor"
// because their handlers apply the free rules themselves (daily meter, 720p, network and human
// checks, Stories for members).
// Social, Stories, Flares, reactions, comments and paid courses stay with members.
export const ROUTE_ACCESS: Record<string, RouteRule> = {
  "/api/health": "visitor",
  "/api/auth/login": "visitor",
  "/api/auth/callback": "visitor",
  "/api/auth/logout": "visitor",
  "/api/auth/session": "visitor",

  // Infrastructure endpoint served outside app/: the image optimizer.
  "/_vinext/image": "visitor",
  "/": "visitor",
  "/contact": "visitor",
  "/academy": "visitor",
  "/academy/advanced-skills": "visitor",
  "/academy/certificates/[certificateId]": "member_unverified",
  "/academy/courses/[slug]": "visitor",
  "/academy/courses/[slug]/preview/[lessonId]": "visitor",
  "/academy/firearms-101": "visitor",
  "/academy/gunsmith": "visitor",
  "/academy/learn/[courseId]": "member_unverified",
  "/academy/library": "member_unverified",
  "/academy/purchase/[courseId]": "member_unverified",
  "/academy/skills-and-training": "visitor",
  "/academy/sport-shooting": "visitor",
  "/academy/teach": "member_unverified",
  "/academy/teach/onboarding": "member_unverified",
  "/academy/teach/onboarding/[step]": "member_unverified",
  "/academy/upcoming/[slug]": "visitor",
  "/account": "signed_in",
  "/account/advertising": "member_unverified",
  "/account/billing": "signed_in",
  "/account/bookings": "member_unverified",
  "/account/community": "signed_in",
  "/account/delete": (_path, read) => (read ? "visitor" : "signed_in"),
  "/account/invoices": "member_unverified",
  "/account/orders": "member_unverified",
  "/account/settings": "signed_in",
  "/account/templates": "member_unverified",
  "/activate": "signed_in",
  "/advertise": "visitor",
  // Rendered by the Worker, with status 404, for document requests to unlisted addresses.
  "/page-not-found": "visitor",
  "/api/academy-studio/files": "studio",
  "/api/academy-studio/h5p/[...path]": "studio",
  "/api/academy-studio/instructors/[channelId]/review": "studio",
  "/api/academy-studio/workspace": "studio",
  "/api/academy-studio/workspace/upload": "studio",
  "/api/academy/banners/[slot]": publicRead,
  "/api/academy/certificates/[certificateId]": "member_unverified",
  "/api/academy/checkout/[orderId]": "member_unverified",
  "/api/academy/courses/[courseId]": "member_unverified",
  "/api/academy/courses/[courseId]/checkout": "member_unverified",
  "/api/academy/courses/[courseId]/enroll": "member_unverified",
  "/api/academy/courses/[courseId]/preview/[lessonId]": "visitor",
  "/api/academy/courses/[courseId]/preview/[lessonId]/content": "visitor",
  "/api/academy/courses/[courseId]/preview/[lessonId]/file": "visitor",
  "/api/academy/courses/[courseId]/preview/[lessonId]/view": "visitor",
  "/api/academy/courses/[courseId]/reviews": communityWrite,
  "/api/academy/covers/[slug]": publicRead,
  "/api/academy/enquiries": "member_unverified",
  "/api/academy/h5p-video/[lessonId]": "member_unverified",
  "/api/academy/instructor-applications": "member_unverified",
  "/api/academy/instructor-onboarding": "member_unverified",
  "/api/academy/learner/courses": "member_unverified",
  "/api/academy/learner/courses/[courseId]": "member_unverified",
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/captions": "member_unverified",
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/content": "member_unverified",
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/file": "member_unverified",
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/forum": communityWrite,
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/h5p/[...path]": "member_unverified",
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/notes": "member_unverified",
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/playback": "member_unverified",
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/resume": "member_unverified",
  "/api/academy/learner/courses/[courseId]/lessons/[lessonId]/view": "member_unverified",
  "/api/academy/learner/courses/[courseId]/progress": "member_unverified",
  "/api/academy/payment": "member_unverified",
  "/api/account/access": "signed_in",
  "/api/account/billing": "signed_in",
  "/api/account/brands/[slug]/follow": communityWrite,
  "/api/account/businesses/[slug]/follow": communityWrite,
  "/api/account/community-profile": "signed_in",
  "/api/account/community-verification": "signed_in",
  "/api/account/creators/[slug]/follow": communityWrite,
  "/api/account/delete": "signed_in",
  "/api/account/export": "signed_in",
  "/api/account/preferences": "signed_in",
  "/api/account/sessions": "signed_in",
  "/api/account/sessions/[id]": "signed_in",
  "/api/account/profile": "signed_in",
  "/api/account/subscription": "signed_in",
  "/api/account/subscription/membership": "signed_in",
  "/api/account/subscription/membership/manage": "signed_in",
  "/api/account/vault-contact": "signed_in",
  "/api/billing/[scope]": (path) =>
    [
      "/api/billing/instructor",
      "/api/billing/advertising-studio",
      "/api/billing/settlements",
      "/api/billing/enquiries",
    ].includes(path)
      ? "studio"
      : "member_unverified",
  "/api/brand-studio/channels/[slug]": "studio",
  "/api/brand-studio/channels/[slug]/artwork": "studio",
  "/api/brand-studio/channels/[slug]/artwork/[slot]": "studio",
  "/api/brand-studio/channels/[slug]/business-profile": "studio",
  "/api/brand-studio/channels/[slug]/captions": "studio",
  "/api/brand-studio/channels/[slug]/connections/[connectionId]": "studio",
  "/api/brand-studio/channels/[slug]/connections/manual": "studio",
  "/api/brand-studio/channels/[slug]/creator-profile": "studio",
  "/api/brand-studio/channels/[slug]/destinations/[destinationId]/review": "studio",
  "/api/brand-studio/channels/[slug]/flares": "studio",
  "/api/brand-studio/channels/[slug]/flares/[flareId]": "studio",
  "/api/brand-studio/channels/[slug]/official-media/[mediaId]/free-preview": "studio",
  "/api/brand-studio/channels/[slug]/media-management": "studio",
  "/api/brand-studio/channels/[slug]/media/[mediaId]/thumbnail": "studio",
  "/api/brand-studio/channels/[slug]/view-totals": "studio",
  "/api/brand-studio/channels/[slug]/media-reviews": "studio",
  "/api/brand-studio/channels/[slug]/mux-uploads": "studio",
  "/api/brand-studio/channels/[slug]/drive-video": "studio",
  "/api/brand-studio/channels/[slug]/official-media/[mediaId]/library": "studio",
  "/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback": "studio",
  "/api/brand-studio/channels/[slug]/official-media/[mediaId]/publish": "studio",
  "/api/brand-studio/channels/[slug]/overview": "studio",
  "/api/brand-studio/channels/[slug]/plans": "studio",
  "/api/brand-studio/channels/[slug]/plans/[planId]/final-confirm": "studio",
  "/api/brand-studio/channels/[slug]/plans/[planId]/owner-approve": "studio",
  "/api/brand-studio/channels/[slug]/plans/[planId]/submit": "studio",
  "/api/brand-studio/channels/[slug]/public-profile": "studio",
  "/api/brand-studio/channels/[slug]/social-links": "studio",
  "/api/brand-studio/channels/[slug]/social-links/[linkId]": "studio",
  "/api/brand-studio/channels/[slug]/submissions": "studio",
  "/api/brand-studio/channels/[slug]/submissions/[submissionId]": "studio",
  "/api/brand-studio/channels/[slug]/trust": "studio",
  "/api/brand-studio/channels/[slug]/zinzan": "studio",
  "/api/brand-studio/channels/[slug]/youtube/start": "studio",
  "/api/brand-studio/channels/[slug]/zinzan/link": "studio",
  "/api/brand-studio/invitations/accept": "signed_in",
  "/api/brand-studio/oauth/youtube/callback": "studio",
  "/api/brand-studio/session": "studio",
  "/api/funnel": "member_unverified",
  "/api/internal/media-recovery": "machine",
  "/api/internal/original-source/[originalId]": "machine",
  "/api/internal/owner-backup": "machine",
  "/api/internal/asset-source/[assetId]": "machine",
  "/api/invitations": "machine",
  "/api/invitations/accept": "signed_in",
  // Signing in is checked inside: a phone that has signed out must still be able to switch off.
  "/api/mobile/v1/alerts": "visitor",
  "/api/mobile/v1/analytics": "visitor",
  "/api/mobile/v1/brands": "visitor",
  "/api/mobile/v1/brands/[slug]": "visitor",
  "/api/mobile/v1/catalogue": "visitor",
  "/api/mobile/v1/films/[filmId]": "visitor",
  "/api/mobile/v1/films/[filmId]/playback": "visitor",
  "/api/mobile/v1/news/[slug]": publicRead,
  "/api/mobile/v1/session": "machine",
  "/api/mobile/v1/settings": "visitor",
  "/api/mobile/v1/squad": "visitor",
  "/api/search": "visitor",
  // The photos of published products are part of the store's public pages.
  "/api/shop/[...path]": (path, read) => {
    const part = path.split("/")[3];
    if (part === "studio") return "studio";
    return read && (part === "images" || part === "gallery") ? "visitor" : "member_unverified";
  },
  "/api/shop/checkout/sandbox": "member_unverified",
  "/api/shop/cms": "studio",
  "/api/shop/cms/dealers": "studio",
  "/api/shop/dealers": "visitor",
  "/api/shop/guest-checkout": "visitor",
  "/api/shop/loyalty": "visitor",
  "/api/social/[...path]": socialAccess,
  "/api/brand-packs": "visitor",
  "/api/brand-packs/[id]/media": "visitor",
  "/api/studio/academy-banners": "studio",
  "/api/studio/account-inventory": "studio",
  "/api/studio/bootstrap": "studio",
  "/api/studio/brand-access": "studio",
  "/api/studio/brand-access/invitations/[invitationId]": "studio",
  "/api/studio/brand-access/memberships/[membershipId]": "studio",
  "/api/studio/brand-capabilities": "studio",
  "/api/studio/brand-capabilities/[slug]": "studio",
  "/api/studio/brand-packs": "studio",
  "/api/studio/brand-packs/[id]/media/[slot]": "studio",
  "/api/studio/brand-packs/[id]/publish": "studio",
  "/api/studio/brand-public-profiles/[slug]": "studio",
  "/api/studio/broadcasts": "studio",
  "/api/studio/broadcasts/[eventId]": "studio",
  "/api/studio/broadcasts/[eventId]/ingest": "studio",
  "/api/studio/broadcasts/[eventId]/playback": "studio",
  "/api/studio/broadcasts/destinations/[destinationId]": "studio",
  "/api/studio/business-public-profiles/[slug]": "studio",
  "/api/studio/calendar": "studio",
  "/api/studio/channel-identities/[slug]": "studio",
  "/api/studio/channel-workspaces": "studio",
  "/api/studio/community-verification": "studio",
  "/api/studio/creator-public-profiles/[slug]": "studio",
  "/api/studio/creator-submissions/[submissionId]/release": "studio",
  "/api/studio/creator-upload-reviews": "studio",
  "/api/studio/director": "studio",
  "/api/studio/director/access": "studio",
  "/api/studio/director/opli/[...path]": "studio",
  "/api/studio/flare-upload-reviews": "studio",
  "/api/studio/funnel": "studio",
  "/api/studio/homepage": "studio",
  "/api/studio/homepage/slots": "studio",
  "/api/studio/hotspots": "studio",
  "/api/studio/hotspots/[sceneId]": "studio",
  "/api/studio/hotspots/[sceneId]/image": "studio",
  "/api/studio/invitations": "studio",
  "/api/studio/invitations/dispatch": "studio",
  "/api/studio/invitations/import": "studio",
  "/api/studio/invitations/purge": "studio",
  "/api/studio/leads": "studio",
  "/api/studio/live-shows": "studio",
  "/api/studio/live-shows/[showId]": "studio",
  "/api/studio/live-shows/[showId]/image": "studio",
  "/api/studio/media-processing/[jobId]/reconcile": "studio",
  "/api/studio/media-processing/[jobId]/submit": "studio",
  "/api/studio/media-recovery": "studio",
  "/api/studio/media-review": "studio",
  "/api/studio/media-review/[mediaId]": "studio",
  "/api/studio/media-upload-reviews": "studio",
  "/api/studio/media-uploads": "studio",
  "/api/studio/media-uploads/[uploadId]": "studio",
  "/api/studio/media-uploads/[uploadId]/complete": "studio",
  "/api/studio/media-uploads/[uploadId]/parts/[partNumber]": "studio",
  "/api/studio/media-uploads/[uploadId]/rights": "studio",
  "/api/studio/media-uploads/[uploadId]/verify-archive": "studio",
  "/api/studio/news": "studio",
  "/api/studio/news/access": "studio",
  "/api/studio/news/photo": "studio",
  "/api/studio/official-channel-media/[mediaId]/attach-upload": "studio",
  "/api/studio/official-channel-media/[mediaId]/release": "studio",
  "/api/studio/originals": "studio",
  "/api/studio/originals/[originalId]": "studio",
  "/api/studio/originals/[originalId]/parts/[partNumber]": "studio",
  "/api/studio/originals/[originalId]/parts/[partNumber]/from-drive": "studio",
  "/api/studio/overview": "studio",
  "/api/studio/owners": "studio",
  "/api/studio/partner-assets": "studio",
  "/api/studio/partner-assets/[assetId]": "studio",
  "/api/studio/partner-messages": "studio",
  "/api/studio/watch-featured": "studio",
  "/api/studio/partner-messages/[messageId]": "studio",
  "/api/studio/playback-test": "studio",
  "/api/studio/prerolls": "studio",
  "/api/studio/prerolls/[spotId]": "studio",
  "/api/studio/settings-check": "studio",
  "/api/studio/referrals": "studio",
  "/api/v1/analytics/outbound": "visitor",
  "/api/v1/analytics/config": publicRead,
  "/api/v1/brand-artwork/[slug]/[slot]": publicRead,
  "/api/v1/brand-still/[slug]": publicRead,
  "/api/v1/business-artwork/[slug]/[slot]": publicRead,
  "/api/v1/business-films/[itemId]/captions": "visitor",
  "/api/v1/business-films/[itemId]/playback": "visitor",
  "/api/v1/business-films/[itemId]/thumbnail": "visitor",
  "/api/v1/calendar": publicRead,
  "/api/v1/calendar/[id]": publicRead,
  "/api/v1/calendar/invite": publicRead,
  "/api/v1/catalog/home": "member_unverified",
  "/api/v1/channels/[slug]/flares": publicRead,
  "/api/v1/channels/[slug]/flares/[flareId]/image": publicRead,
  "/api/v1/channels/[slug]/flares/[flareId]/reactions": "member_unverified",
  "/api/v1/channels/[slug]/live-shows/[showId]": publicRead,
  "/api/v1/channels/[slug]/official-media": publicRead,
  "/api/v1/channels/[slug]/social-links": publicRead,
  "/api/v1/channels/founding-brands": publicRead,
  "/api/v1/creator-artwork/[slug]/[slot]": publicRead,
  "/api/v1/creator-films/[itemId]/captions": "visitor",
  "/api/v1/creator-films/[itemId]/playback": "visitor",
  "/api/v1/creator-onboarding": "member_unverified",
  "/api/v1/creators/[slug]/films": publicRead,
  "/api/v1/device-authorizations": "machine",
  "/api/v1/device-authorizations/[deviceCode]": "machine",
  "/api/v1/device-authorizations/approve": "studio",
  "/api/v1/homepage": publicRead,
  "/api/v1/homepage/assets/[assetId]": publicRead,
  "/api/v1/homepage/slots/[slot]/playback": "member_unverified",
  "/api/v1/live-shopping": publicRead,
  "/api/v1/live-shopping/shows/[showId]": publicRead,
  "/api/v1/live-shopping/shows/[showId]/image": publicRead,
  "/api/v1/live-shopping/shows/[showId]/messages": "member_unverified",
  "/api/v1/live-shopping/shows/[showId]/messages/[messageId]/report": "member_unverified",
  "/api/v1/live-shopping/shows/[showId]/playback": publicRead,
  "/api/v1/news": publicRead,
  "/api/v1/news/latest": publicRead,
  "/api/v1/newsletter-preferences": "member_unverified",
  "/api/v1/official-channel-media/[itemId]/playback": "visitor",
  "/api/v1/official-channel-media/[itemId]/shopping": "member_unverified",
  "/api/v1/official-channel-media/[itemId]/source": "studio",
  "/api/v1/partners/[messageId]/click": "member_unverified",
  "/api/v1/partners/[messageId]/impression": "member_unverified",
  "/api/v1/partners/assets/[assetId]": publicRead,
  "/api/v1/partners/home": publicRead,
  "/api/v1/playback-sessions": "member_unverified",
  "/api/v1/prerolls": "visitor",
  "/api/v1/prerolls/events": "visitor",
  "/api/v1/progress": "member_unverified",
  "/api/v1/shop-hotspots": publicRead,
  "/api/v1/shop-hotspots/[sceneId]/image": publicRead,
  "/api/v1/short-form-videos": "member_unverified",
  "/api/v1/tngo-enquiries": publicRead,
  "/api/v1/tngo-socials": publicRead,
  "/api/v1/watch/[itemId]/actions": "member_unverified",
  "/api/v1/watch/[itemId]/captions": "visitor",
  "/api/v1/watch/[itemId]/thumbnail": publicRead,
  "/api/v1/watch/progress": "member_unverified",
  "/api/webhooks/mux": "machine",
  "/api/webhooks/social-account": "machine",
  "/api/webhooks/stripe-academy": "machine",
  "/brand-channel-guide": "member_unverified",
  "/brands": "visitor",
  "/brands/[slug]": "visitor",
  "/brands/[slug]/library": "visitor",
  "/brands/onboarding": "visitor",
  "/broadcast-media/[file]": publicRead,
  "/businesses/[slug]": "visitor",
  "/calendar": "visitor",
  "/calendar/[id]": "visitor",
  "/calendar/submit": "visitor",
  "/channel-access": "studio",
  "/brand-studio": "studio",
  "/channel-studio": "studio",
  "/channel-studio/settlements": "studio",
  "/course-studio": "studio",
  "/course-studio/bookings": "studio",
  "/creators": "visitor",
  "/creators/[slug]": "visitor",
  "/creators/onboarding": "member_unverified",
  "/creators/sign-up": "member_unverified",
  "/enquire": "visitor",
  "/install": "visitor",
  "/instructors/[slug]": "visitor",
  "/instructors/book": "member_unverified",
  "/invite": "visitor",
  "/invite/accept": "signed_in",
  "/welcome": "signed_in",
  "/legal": "visitor",
  "/legal/[policy]": "visitor",
  "/news": "visitor",
  "/news/[slug]": "visitor",
  "/news/body-images/[slug]/[file]": "visitor",
  "/news/images/[...key]": "visitor",
  "/news/latest": "visitor",
  "/news/rss.xml": "visitor",
  "/news/sitemap.xml": "visitor",
  "/robots.txt": "visitor",
  "/search": "visitor",
  "/live-shopping": "visitor",
  "/live-shopping/[showId]": "visitor",
  "/shooting-sports": "visitor",
  "/shop": "visitor",
  "/shop/[product]": "visitor",
  "/shop/cart": "member_unverified",
  "/shop/checkout": "member_unverified",
  "/shop/cms": "studio",
  "/shop/collections/[slug]": "visitor",
  "/shop/configurator": "visitor",
  "/shop/dealers": "visitor",
  "/shop/feed.xml": "visitor",
  "/shop/ffl-guide": "visitor",
  "/shop/orders": "member_unverified",
  "/shop/orders/[orderId]": "member_unverified",
  "/shop/sitemap.xml": "visitor",
  "/sign-in": "visitor",
  "/sign-up": "visitor",
  "/sign-up/checkout": "signed_in",
  "/sitemap.xml": "visitor",
  "/social": publicRead,
  "/social/security": publicRead,
  "/social/[[...path]]": "member_unverified",
  "/store": "visitor",
  "/studio": "studio",
  "/studio/academy": "studio",
  "/studio/accounts": "studio",
  "/studio/advertising": "studio",
  "/studio/brand-packs": "studio",
  "/studio/brands": "studio",
  "/studio/brands/capacity": "studio",
  "/studio/broadcasts": "studio",
  "/studio/calendar": "studio",
  "/studio/channel-access": "studio",
  "/studio/community-verification": "studio",
  "/studio/enquiries": "studio",
  "/studio/homepage": "studio",
  "/studio/hotspots": "studio",
  "/studio/intake": "studio",
  "/studio/invitations": "studio",
  "/studio/leads": "studio",
  "/studio/live-shopping": "studio",
  "/studio/media-review": "studio",
  "/studio/news": "studio",
  "/studio/prerolls": "studio",
  "/studio/processing": "studio",
  "/studio/settlements": "studio",
  "/studio/social-moderation": "studio",
  "/studio/templates": "studio",
  "/tv": "member_unverified",
  "/viewers/[slug]": "member_unverified",
  // The embed Worker and route both verify the client, exact origin and released channel film.
  "/embed/[key]/[video]": "visitor",
  "/watch": "visitor",
  "/watch/films/[itemId]": "visitor",
};

// Match literal routes first (including static siblings such as /creators/onboarding).
// Dynamic route segments are ordered before catch-alls at the same depth.
const dynamicRoutes = Object.keys(ROUTE_ACCESS)
  .filter((pattern) => pattern.includes("["))
  .sort((a, b) => {
    const rank = (part: string) => (part.includes("...") ? 0 : part.startsWith("[") ? 1 : 2);
    const left = a.split("/"),
      right = b.split("/");
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      const difference = rank(right[i]) - rank(left[i]);
      if (difference) return difference;
    }
    return right.length - left.length;
  })
  .map((pattern) => {
    const source = pattern
      .split("/")
      .slice(1)
      .map((part) => {
        if (part.startsWith("[[...")) return "(?:/.+)?";
        if (part.startsWith("[...")) return "/.+";
        if (part.startsWith("[")) return "/[^/]+";
        return "/" + part.replaceAll(".", "\\.");
      })
      .join("");
    return { pattern, matcher: new RegExp("^" + source + "$") };
  });

export function routeAccess(pathname: string, method = "GET"): RouteLevel | undefined {
  let path = pathname.replace(/\/$/, "") || "/";
  if (!path.startsWith("/api/")) path = path.replace(/\.rsc$/, "") || "/";
  try {
    const parts = path.split("/").map(decodeURIComponent);
    if (
      parts.some(
        (part) => part.includes("/") || part.includes("\\") || part === "." || part === "..",
      )
    )
      return undefined;
    path = parts.join("/");
  } catch {
    return undefined;
  }
  const pattern = Object.hasOwn(ROUTE_ACCESS, path)
    ? path
    : dynamicRoutes.find((route) => route.matcher.test(path))?.pattern;
  if (!pattern) return undefined;
  const rule = ROUTE_ACCESS[pattern];
  return typeof rule === "function"
    ? rule(path, method === "GET" || method === "HEAD", method)
    : rule;
}
