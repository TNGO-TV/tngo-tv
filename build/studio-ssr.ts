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
      if (source.split(eager).length !== 2)
        throw new Error("Review Studio SSR preloading after the vinext update");
      return source.replace(
        eager,
        `if (navContext?.pathname !== "/studio" && !navContext?.pathname?.startsWith("/studio/")) ${eager}`,
      );
    },
  };
}
