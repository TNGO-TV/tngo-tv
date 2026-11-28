import { vinextPageResources } from "./build/vinext-page-resources";
import vinext from "vinext";
import { brandsFirstPaint } from "./build/brands-first-paint";
import { defineConfig } from "vite";
import { localBindings } from "./build/local-bindings";
import { sites } from "./build/sites-vite-plugin";
import { h5pWorkerCompatibility } from "./build/h5p-worker-compat.mjs";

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
  return {
    // Preserve the existing RSC layout boundaries in the server bundle. Otherwise
    // the CSS resource manifest assigns every route's styles to the same index
    // chunk, making the Brands opening load unrelated Academy/Studio/Social CSS.
    // Vite still emits, orders and serves all styles through its normal pipeline.
    environments: {
      // The Worker uses named, content-hashed styles to inline the Brands first paint.
      client: {
        build: {
          rolldownOptions: {
            output: {
              assetFileNames: "assets/[name]-[hash][extname]",
              chunkFileNames: "assets/[hash].js",
              entryFileNames: "assets/[hash].js",
            },
          },
        },
      },
      rsc: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  { name: "site-layout", test: /[/\\]app[/\\]layout\.tsx$/, priority: 2 },
                  {
                    name: "brands-layout",
                    test: /[/\\]app[/\\]brands[/\\]layout\.tsx$/,
                    priority: 1,
                  },
                  // Shared channel CSS must follow detail pages, not the index chunk.
                  {
                    name: "channel-page",
                    test: /[/\\]app[/\\]channels[/\\]channel-page\.tsx$/,
                    priority: 1,
                  },
                  // React preloads rendered fallback resources even before an error.
                  {
                    name: "brand-recovery",
                    test: /[/\\]app[/\\]manufacturers[/\\]not-found\.tsx$/,
                    priority: 1,
                  },
                  // Keep the root layout, Brands shell and recovery styles in their own groups.
                  {
                    name: "index",
                    test: (id: string) =>
                      /[/\\]app[/\\].*\.css$/.test(id) &&
                      !/[/\\](?:globals|v11|broadcast|brand-typography|figma-page-frame|brands|brand-recovery|channel-page)\.css$/.test(
                        id,
                      ),
                    priority: -1,
                  },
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
      vinextPageResources(),
      h5pWorkerCompatibility(),
      // Keep route-specific styles with their individual client component entries.
      vinext({ disableNextLikeChunking: true }),
      sites(),
      brandsFirstPaint(build),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        config: localBindingConfig,
      }),
    ],
  };
});
