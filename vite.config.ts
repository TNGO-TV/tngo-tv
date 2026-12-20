import { studioSsr } from "./build/studio-ssr";
import vinext from "vinext";
import { defineConfig } from "vite";
import { localBindings } from "./build/local-bindings";
import { sites } from "./build/sites-vite-plugin";
import { h5pWorkerCompatibility } from "./build/h5p-worker-compat.mjs";
import { ROUTE_STYLES_NAMED_PRIORITY, routeStyles } from "./build/route-styles";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID = "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = localBindings;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

const localBindingConfig = {
  assets: { binding: "ASSETS" },
  images: { binding: "IMAGES" },
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "site-creator-d1",
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  const build = String(Date.now());
  const styles = routeStyles(process.cwd());
  return {
    // Preserve the existing RSC layout boundaries in the server bundle. Otherwise
    // the CSS resource manifest assigns every route's styles to the same index
    // chunk, making the Brands opening load unrelated Academy/Studio/Social CSS.
    // Vite still emits, orders and serves all styles through its normal pipeline.
    environments: {
      rsc: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: "site-layout",
                    test: /[/\\]app[/\\]layout\.tsx$/,
                    priority: ROUTE_STYLES_NAMED_PRIORITY + 2,
                    // The Worker also imports the pure viewport helper. Capturing
                    // layout dependencies in a single chunk pulls the entire
                    // layout/router into startup through that shared helper.
                    // Split by entry reachability, preserving strict RSC exports.
                    entriesAware: true,
                  },
                  {
                    name: "brands-layout",
                    test: /[/\\]app[/\\]brands[/\\]layout\.tsx$/,
                    priority: ROUTE_STYLES_NAMED_PRIORITY + 1,
                  },
                  // Shared channel CSS must follow detail pages, not the index chunk.
                  {
                    name: "channel-page",
                    test: /[/\\]app[/\\]channels[/\\]channel-page\.tsx$/,
                    priority: ROUTE_STYLES_NAMED_PRIORITY + 1,
                  },
                  // React preloads rendered fallback resources even before an error.
                  {
                    name: "brand-recovery",
                    test: /[/\\]app[/\\]manufacturers[/\\]not-found\.tsx$/,
                    priority: ROUTE_STYLES_NAMED_PRIORITY + 1,
                  },
                  // Every other page module in its own chunk: see build/route-styles.ts.
                  ...styles.groups,
                ],
              },
            },
          },
        },
      },
    },
    define: { __TNGO_BRANDS_BUILD__: JSON.stringify(build) },
    server: {
      host: "0.0.0.0",
      allowedHosts: ["terminal.local"],
      ...(isCodexSeatbeltSandbox ? { watch: { useFsEvents: false, usePolling: true } } : {}),
    },
    plugins: [
      h5pWorkerCompatibility(),
      studioSsr(),
      vinext(),
      styles.plugin,
      sites(),
      {
        // The build stamp keys the public page cache; tests read it from this asset name.
        name: "tngo-build-stamp",
        apply: "build",
        generateBundle() {
          if (this.environment.name === "client")
            this.emitFile({ type: "asset", fileName: `assets/build-${build}.json`, source: "{}" });
        },
      },
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        config: localBindingConfig,
      }),
    ],
  };
});
