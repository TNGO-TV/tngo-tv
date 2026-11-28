import { cp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { Plugin } from "vite";

// Package the player assets and SQL migrations with the build.
export function sites(): Plugin {
  let root = process.cwd();

  return {
    name: "sites",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    async closeBundle() {
      // Pinned installed player assets are packaged with the existing site.
      const playerDirectory = resolve(root, "dist/client/tngo-h5p/standalone");
      await mkdir(playerDirectory, { recursive: true });
      await cp(resolve(root, "node_modules/h5p-standalone/dist"), playerDirectory, {
        recursive: true,
      });
      await cp(
        resolve(root, "node_modules/hls.js/dist/hls.min.js"),
        resolve(root, "dist/client/tngo-h5p/hls.min.js"),
      );
      await cp(resolve(root, "drizzle"), resolve(root, "dist/drizzle"), { recursive: true });
    },
  };
}
