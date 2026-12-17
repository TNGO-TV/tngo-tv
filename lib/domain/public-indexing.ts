import { publicBrowsingPage } from "./public-browsing";
export const publicIndexingEnabled = (value?: string) => value === "true";
export function indexablePublicRequest(host: string, pathname: string, enabled?: string) {
  return (
    publicIndexingEnabled(enabled) &&
    ["tngo.tv", "www.tngo.tv", "shop.tngo.tv"].includes(host) &&
    publicBrowsingPage(pathname)
  );
}
export function publicRobots(enabled?: string) {
  const index = publicIndexingEnabled(enabled);
  return {
    index,
    follow: index,
    nocache: !index,
    googleBot: { index, follow: index, noimageindex: !index },
  };
}
