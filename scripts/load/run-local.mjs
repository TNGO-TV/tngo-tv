// Always provisions disposable local data and a run-only synthetic identity. No provider forwarding.
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startCheckerWorker } from "../local-page-worker.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url));
const map = JSON.parse(
  await readFile(new URL("../../tests/fixtures/pages/routes.json", import.meta.url), "utf8"),
);
const paths = ["/", "/news", "/watch", "/shop", "/account"];
const pages = Object.values(map.pages).filter((p) => paths.includes(p.route));
pages.push({ route: "/load-fixture", fixture: "tests/fixtures/pages/load-enquiries.sql" });
const worker = await startCheckerWorker(root, pages);
try {
  let cookies = [];
  await worker.configure(
    {
      addCookies: async (values) => {
        cookies = values;
      },
      addInitScript: async () => {},
    },
    pages.find((p) => p.route === "/account"),
  );
  const child = spawn(
    process.env.TNGO_K6_BINARY ?? "k6",
    ["run", "scripts/load/studio-public.js"],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        TNGO_LOAD_LOCAL: "1",
        TNGO_LOAD_ORIGIN: worker.origin,
        TNGO_LOAD_FIXTURE_COOKIE: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
        TNGO_LOAD_VUS: process.env.TNGO_LOAD_VUS ?? "2",
        TNGO_LOAD_DURATION: process.env.TNGO_LOAD_DURATION ?? "30s",
      },
    },
  );
  process.exitCode = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  await worker.close();
}
