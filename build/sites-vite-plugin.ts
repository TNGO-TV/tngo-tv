import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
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
      // The pinned player emits this fixed inline bootstrap inside each lesson iframe.
      // Package those same instructions as a same-origin asset for the site's script policy.
      const bundlePath = resolve(playerDirectory, "frame.bundle.js");
      const bundle = await readFile(bundlePath, "utf8");
      const bootstrap =
        "H5PIntegration = window.parent.H5PIntegration; var H5P = H5P || {}; H5P.externalEmbed = false;";
      const inline = `<script>${bootstrap}<\\/script>`;
      if (bundle.split(inline).length !== 2) throw new Error("Pinned H5P iframe bootstrap changed");
      await writeFile(resolve(playerDirectory, "frame-init.js"), bootstrap);
      await writeFile(
        bundlePath,
        bundle.replace(inline, "<script src='/tngo-h5p/standalone/frame-init.js'><\\/script>"),
      );
      await cp(
        resolve(root, "node_modules/hls.js/dist/hls.min.js"),
        resolve(root, "dist/client/tngo-h5p/hls.min.js"),
      );
      await cp(resolve(root, "drizzle"), resolve(root, "dist/drizzle"), { recursive: true });
    },
  };
}
