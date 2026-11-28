import type { Plugin } from "vite";

// vinext 1.4.7 embeds the default HTTP error UI and double-quoted Flight strings
// in every document. Keep the UI in a reusable client module and keep text chunks compact.
export function vinextPageResources(): Plugin {
  return {
    name: "vinext-page-resources",
    enforce: "pre",
    apply: "build",
    transform: {
      filter: {
        id: /[/\\]vinext[/\\]dist[/\\](?:shims[/\\]http-access-error-fallback|server[/\\]app-ssr-stream)\.js$/,
      },
      handler(code, id) {
        if (id.endsWith("http-access-error-fallback.js")) return '"use client";\n' + code;
        const push = 'return NAVIGATION_RUNTIME_RSC_PUSH_PREFIX + json + ")";';
        if (!code.includes(push))
          this.error("Review the inline Flight serializer for this vinext version");
        return (
          'import { inlineFlightText } from "/build/inline-flight-text.mjs";\n' +
          code.replace(
            push,
            'return NAVIGATION_RUNTIME_RSC_PUSH_PREFIX + inlineFlightText(json) + ")";',
          )
        );
      },
    },
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        if (this.environment.name !== "rsc") return;
        // These sheets accompanied the shared server stylesheet before the upgrade.
        // Record the dependency before the client build generates its RSC resource manifest.
        const shared = Object.keys(bundle).filter((file) =>
          /^assets\/(?:brands-layout|brand-recovery)-[\w-]+\.css$/.test(file),
        );
        for (const output of Object.values(bundle)) {
          if (output.type !== "chunk") continue;
          const css = output.viteMetadata?.importedCss;
          if (css && [...css].some((file) => /^assets\/index-[\w-]+\.css$/.test(file))) {
            for (const file of shared) css.add(file);
          }
        }
      },
    },
  };
}
