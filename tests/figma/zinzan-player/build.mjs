// Run in a disposable checkout. The normal vinext build never loads this fixture plugin.
import { createBuilder } from "vite";
import { fileURLToPath } from "node:url";
const fixture = fileURLToPath(new URL("./fixture-film-frame.tsx", import.meta.url));
const builder = await createBuilder({
  plugins: [
    {
      name: "checker-film-shopper-fixture",
      enforce: "pre",
      resolveId(source, importer) {
        if (source === "./film-frame" && importer?.endsWith("/app/watch/films/[itemId]/page.tsx"))
          return fixture;
      },
    },
  ],
});
await builder.buildApp();
