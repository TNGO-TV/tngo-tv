import type { Plugin } from "vite";

// vinext 0.0.50 preloads the entire application's client-reference registry on
// the first document render. React Flight already loads each referenced module
// through Vite's memoized client require as it decodes the Studio response.
export function studioSsr(): Plugin {
  return {
    name: "tngo-studio-ssr",
    enforce: "pre",
    transform(source, id) {
      if (!id.replaceAll("\\", "/").split("?")[0].endsWith("/vinext/dist/server/app-ssr-entry.js"))
        return null;
      const eager = "await clientReferencePreloader.preload();";
      const ready = "if (options?.waitForAllReady === true) await htmlStream.allReady;";
      if (source.split(eager).length !== 2 || source.split(ready).length !== 2)
        throw new Error("Review Studio SSR preloading after the vinext update");
      // Initial HTML must remain readable without JavaScript. Otherwise these
      // loading boundaries leave the resolved page in React's hidden segment.
      // This hook renders documents only; RSC client navigations still stream
      // their route loading states normally.
      return source
        .replace(
          eager,
          `if (navContext?.pathname !== "/studio" && !navContext?.pathname?.startsWith("/studio/")) ${eager}`,
        )
        .replace(
          ready,
          `if (options?.waitForAllReady === true || ["/watch", "/brands", "/academy", "/news", "/shop", "/studio"].some(route => navContext?.pathname === route || navContext?.pathname?.startsWith(route + "/"))) await htmlStream.allReady;`,
        );
    },
  };
}
