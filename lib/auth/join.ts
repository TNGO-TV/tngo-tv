import { routeAccess } from "../domain/access";

const origin = "https://tngo.tv";

export function joinDestination(value: unknown): string {
  // Switching from registration to sign-in and back wraps the join continuation once.
  if (typeof value === "string" && value.startsWith("/sign-up?return_to="))
    value = new URLSearchParams(value.slice("/sign-up?".length)).get("return_to");
  if (
    typeof value !== "string" ||
    value.length > 1024 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u001f]/.test(value)
  )
    return "/";
  const url = new URL(value, origin);
  const path = url.pathname;
  const level = routeAccess(path);
  if (!level) return "/";
  const decodedPath = decodeURIComponent(path).replace(/\/+$/, "");
  if (
    url.origin !== origin ||
    path.startsWith("//") ||
    decodedPath.endsWith(".rsc") ||
    /^\/(?:api|sign-up|sign-in|activate|_vinext|__clerk)(?:\/|$)/.test(decodedPath) ||
    decodedPath.startsWith("/invite/") ||
    (decodedPath === "/account/community" && url.searchParams.has("join_return_to"))
  )
    return "/";
  return level === "machine" ? "/" : path + url.search + url.hash;
}

export function joinReferrer(value: string | null) {
  if (!value || !URL.canParse(value)) return "/";
  const url = new URL(value);
  return url.origin === origin ? joinDestination(url.pathname + url.search + url.hash) : "/";
}

export function joinPath(destination: string) {
  return "/sign-up?" + new URLSearchParams({ return_to: joinDestination(destination) });
}
