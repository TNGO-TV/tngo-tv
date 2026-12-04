import postcss from "postcss";
import type { Plugin } from "vite";

// The Brands shell and the exact frame supply their own component styles. From
// the site-wide stylesheet only the reset, theme, fonts and gate are critical.
function shellCss(source: string) {
  const root = postcss.parse(source);
  root.walkRules(rule => {
    const selectors = rule.selectors.filter(selector => !selector.includes(".") || /\.(age\w*|eyebrow|siteBrand|siteHeader|foundations\w*|brands\w*|figmaExact\w*|legalFooter|siteFooterHelp)\b/.test(selector));
    if (selectors.length) rule.selectors = selectors;
    else rule.remove();
  });
  return root.toString();
}

export function brandsFirstPaint(build: string): Plugin {
  return {
    name: "brands-first-paint",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        if (this.environment.name !== "client") return;
        const styles: Record<string, string> = {};
        for (const asset of Object.values(bundle)) {
          if (asset.type !== "asset" || !/^assets\/(?:site-layout|brands-layout|figma-layout-view|error|policy-footer|account-panel|channel-media)-[\w-]+\.css$/.test(asset.fileName)) continue;
          const source = typeof asset.source === "string" ? asset.source : new TextDecoder().decode(asset.source);
          const css = asset.fileName.startsWith("assets/site-layout-") ? shellCss(source) : source;
          // Only inline self-contained CSS: relative URLs require an external stylesheet base.
          if (/url\(\s*["']?(?![/#"']|data:|https?:)[\w.]/i.test(css) || /<\/style/i.test(css)) continue;
          styles["/" + asset.fileName] = css;
        }
        this.emitFile({ type: "asset", fileName: `assets/brands-first-paint-${build}.json`, source: JSON.stringify(styles) });
      },
    },
  };
}
