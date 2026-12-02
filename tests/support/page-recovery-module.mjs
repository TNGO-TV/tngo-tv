// The real page-recovery module, bundled for tests that load worker/index.ts with stand-ins.
import { build } from "esbuild";

const output = await build({
  entryPoints: ["worker/page-recovery.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
export const { NOT_FOUND_PAGE, isDocumentRequest } = await import(
  "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64")
);
