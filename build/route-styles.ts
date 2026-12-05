import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

// Server-build chunking that gives every page only the stylesheets its own modules import.
//
// @vitejs/plugin-rsc lists, for each server component, the CSS of the server chunk that holds
// it plus the CSS of every chunk that chunk imports. vinext imports all routes statically from
// one entry, so by default every page shared one chunk and one 300 KB stylesheet. Here each
// server module under app/ gets a chunk of its own. Code outside app/ and "use client"
// references (their styles reach the browser through the client build) go to shared chunks
// that carry no styles, split by which entries use them so the Worker's startup and lazy
// imports stay as they were. A group captures its modules' dependencies too, so groups run leaves
// first: a stylesheet or shared component is placed in its own chunk before any importer can
// take it into theirs.

const MAX_DEPTH = 64;
const LEAF_PRIORITY = 100;
const SHARED_PRIORITY = 300;
export const ROUTE_STYLES_NAMED_PRIORITY = 200;

export function routeStyles(root: string) {
  const app = path.join(path.resolve(root), "app") + path.sep;
  const api = path.join(app, "api") + path.sep;
  const lib = path.join(path.resolve(root), "lib") + path.sep;
  const clientFiles = new Map<string, boolean>();
  const isClient = (id: string) => {
    if (!id.startsWith(app) || !/\.[jt]sx?$/.test(id)) return false;
    if (!clientFiles.has(id))
      clientFiles.set(
        id,
        /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use client["']/.test(readFileSync(id, "utf8")),
      );
    return clientFiles.get(id)!;
  };
  const isPageModule = (id: string) =>
    id.startsWith(app) && !id.startsWith(api) && /\.(?:[jt]sx?|css)$/.test(id) && !isClient(id);
  const isShared = (id: string) =>
    (id.startsWith(lib) || /[/\\]node_modules[/\\]/.test(id) || isClient(id)) &&
    !/\.css(?:\?|$)/.test(id) &&
    // vinext's router entry imports every route; it stays in the entry chunk.
    !/[/\\]vinext[/\\]dist[/\\]server[/\\]app-router-entry\.js$/.test(id);

  // Height of each page module in the server graph: 0 for modules that import no other page
  // module, otherwise one more than the highest module they import.
  const height = new Map<string, number>();
  const plugin: Plugin = {
    name: "tngo-route-styles",
    apply: "build",
    buildEnd() {
      if (this.environment.name !== "rsc") return;
      const imports = new Map<string, string[]>();
      for (const id of this.getModuleIds())
        if (isPageModule(id))
          imports.set(id, (this.getModuleInfo(id)?.importedIds ?? []).filter(isPageModule));
      const visiting = new Set<string>();
      const measure = (id: string): number => {
        const known = height.get(id);
        if (known !== undefined) return known;
        if (visiting.has(id)) return 0; // import cycle: counted from where it was entered
        visiting.add(id);
        let value = 0;
        for (const next of imports.get(id) ?? []) value = Math.max(value, measure(next) + 1);
        visiting.delete(id);
        height.set(id, Math.min(value, MAX_DEPTH));
        return height.get(id)!;
      };
      for (const id of imports.keys()) measure(id);
    },
  };

  const chunkName = (id: string) => "m-" + path.relative(app, id).replace(/[^\w]+/g, "-");
  // Priorities are unsigned. Shared code goes first; then the named groups in vite.config.ts
  // (ROUTE_STYLES_NAMED_PRIORITY and up) keep their modules; then page modules, leaves first.
  const groups = [
    { name: "server-shared", test: isShared, priority: SHARED_PRIORITY, entriesAware: true },
    ...Array.from({ length: MAX_DEPTH + 1 }, (_, depth) => ({
      name: chunkName,
      test: (id: string) => height.get(id) === depth,
      priority: LEAF_PRIORITY - depth,
    })),
  ];
  return { plugin, groups };
}
