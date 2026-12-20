import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { expected } from "../security/passive-response-checks.mjs";

export async function startSyntheticServer() {
  const nonce = randomBytes(24).toString("hex");
  const routes = new Map(
    expected.map(([path, status, body]) => [path, [status, JSON.stringify(body)]]),
  );
  const server = createServer((req, res) => {
    if (req.method !== "GET") {
      res.writeHead(405).end();
      return;
    }
    if (req.url === "/__synthetic__") {
      res.writeHead(200).end(`tngo-synthetic-v1:${nonce}`);
      return;
    }
    const route = routes.get(req.url);
    res.writeHead(route?.[0] ?? 404, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(route?.[1] ?? "{}");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    nonce,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (
    args.length < 1 ||
    args.length > 2 ||
    !["--smoke", "--load", "--stress", "--dry-run"].includes(args[0])
  )
    throw new Error(
      "Usage: node scripts/load/run-synthetic-scale.mjs --dry-run|--smoke|--load|--stress [summary.json]",
    );
  if (args[0] === "--dry-run") {
    console.log(
      "Synthetic loopback only: smoke peaks at 50 VUs; load at 500; stress at 2,000. No app/provider forwarding.",
    );
    return;
  }
  const fixture = await startSyntheticServer();
  try {
    const child = spawn(
      "k6",
      [
        "run",
        ...(args[1] ? ["--summary-export", resolve(args[1])] : []),
        fileURLToPath(new URL("./tngo-k6-scale.js", import.meta.url)),
      ],
      {
        stdio: "inherit",
        // Do not inherit cloud credentials, proxy configuration or k6 target/CLI overrides.
        env: {
          PATH: process.env.PATH,
          K6_NO_USAGE_REPORT: "true",
          TNGO_SYNTHETIC_ORIGIN: fixture.origin,
          TNGO_SYNTHETIC_NONCE: fixture.nonce,
          TNGO_SYNTHETIC_PROFILE: args[0].slice(2),
        },
      },
    );
    const stop = () => child.kill("SIGTERM");
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    try {
      process.exitCode = await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", (code) => resolve(code ?? 1));
      });
      if (args[1]) {
        const summary = JSON.parse(readFileSync(args[1], "utf8"));
        const names = ["http_req_duration", "http_req_failed", "checks{gate:no_5xx}"];
        const numbers = [
          summary.metrics?.[names[0]]?.["p(95)"],
          summary.metrics?.[names[1]]?.value,
          summary.metrics?.[names[2]]?.value,
        ];
        if (!numbers.every(Number.isFinite)) throw new Error("Required k6 summary metrics missing");
        writeFileSync(
          args[1].replace(/\.json$/, "") + ".html",
          "<!doctype html><meta charset=utf-8><title>k6 loopback audit</title><h1>k6 synthetic loopback audit</h1>" +
            "<p>p95: " +
            numbers[0] +
            " ms | request error rate: " +
            numbers[1] +
            " | non-5xx rate: " +
            numbers[2] +
            "</p><p>Not a production benchmark.</p>",
        );
      }
    } finally {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
  } finally {
    await fixture.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => {
    console.error("Synthetic benchmark failed; verify local k6 availability and results.");
    process.exitCode = 1;
  });
}
