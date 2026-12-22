// Stress test for the phone app's own requests. Always a disposable loopback Worker with synthetic
// records: it accepts no address, and the Worker cannot reach any provider.
// Usage: npm run build && node scripts/load/app-stress.mjs [summary.json]
import https from "node:https";
import { readFile, writeFile } from "node:fs/promises";
import { checkerSubject, startCheckerWorker } from "../../tests/helpers/trigger-page-worker.mjs";

const stages = (process.env.TNGO_APP_STAGES ?? "25,100,300,1000,25").split(",").map(Number);
const seconds = Number(process.env.TNGO_APP_STAGE_SECONDS ?? 20);
const { pages: map } = JSON.parse(
  await readFile(new URL("../../tests/fixtures/pages/routes.json", import.meta.url), "utf8"),
);
const viewers = [..."abcdefghijklmnopqrst"].map((letter) => ({
  route: "/load",
  fixture: "tests/fixtures/pages/app-load.sql",
  identity: { id: "fixture_load_" + letter, email: "load" + letter + "@tngo.test" },
}));
const film = Object.values(map).find((page) => page.route === "/watch/films/[itemId]");
const worker = await startCheckerWorker(process.cwd(), [film, ...viewers].filter(Boolean));
const { hostname, port } = new URL((await worker.runtime.ready).origin);
if (hostname !== "127.0.0.1") throw new Error("Loopback only");
// The certificate is made for this run and the address above is always this machine.
const agent = new https.Agent({ keepAlive: true, maxSockets: 2000, rejectUnauthorized: false });

/** One request, read to the end. Status 0 means the connection failed or timed out. */
function call(path, { token, method = "GET", body } = {}) {
  const started = performance.now();
  return new Promise((resolve) => {
    const done = (status, text = "") =>
      resolve({ path, method, status, text, ms: performance.now() - started });
    const request = https.request(
      {
        hostname,
        port,
        path,
        method,
        agent,
        servername: "tngo.tv",
        timeout: 60000,
        headers: {
          host: "tngo.tv",
          accept: "application/json",
          ...(token ? { authorization: "Bearer " + token } : {}),
          ...(body ? { "content-type": "application/json", origin: "https://tngo.tv" } : {}),
        },
      },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => (text += chunk));
        response.on("end", () => done(response.statusCode, text));
        response.on("error", () => done(0));
      },
    );
    request.on("timeout", () => request.destroy());
    request.on("error", (error) => done(0, String(error.code)));
    request.end(body);
  });
}

// What the app asks for as someone opens it and moves through the tabs.
const open = ["/api/mobile/v1/settings", "/api/v1/homepage", "/api/v1/news?limit=12"];
const screens = [
  ["/api/v1/calendar?limit=100&month=2026-12", "/api/v1/calendar/load-event-5"],
  ["/api/v1/channels/founding-brands", "/api/mobile/v1/catalogue", "/api/mobile/v1/squad"],
  ["/api/v1/news?limit=50", "/api/mobile/v1/news/load-article-3"],
];
const memberScreens = [
  ["/api/social/feed?mode=for-you", "/api/social/comments/load_flare_1?type=flare"],
  ["/api/social/profiles/load_p1", "/api/social/profiles/load_p1/flares"],
  ["/api/social/stories?mode=for-you", "/api/social/flares/load_flare_9"],
];
const signedIn = ["/api/social/me", "/api/social/feed?mode=following", "/api/social/notifications"];

try {
  // The app signs in with a bearer token; this run's own issuer makes them.
  const tokens = viewers.map((page) => worker.issuer.token(checkerSubject(page.identity)));
  // Every request must be right with one person before many are sent.
  const single = [];
  for (const path of [...open, ...screens.flat()]) single.push(await call(path));
  for (const path of [...memberScreens.flat(), ...signedIn])
    single.push(await call(path, { token: tokens[0] }));
  for (const r of single)
    console.log(
      r.status,
      Math.round(r.ms) + "ms",
      r.text.length + "B",
      r.path,
      r.status === 200 ? "" : r.text.slice(0, 120),
    );

  const summary = [];
  for (const users of stages) {
    const results = [];
    const until = performance.now() + seconds * 1000;
    await Promise.all(
      Array.from({ length: users }, async (_, i) => {
        const token = i % 3 === 0 ? tokens[i % tokens.length] : undefined;
        // People arrive over two seconds, not in the same millisecond.
        await new Promise((r) => setTimeout(r, Math.random() * 2000));
        for (let turn = 0; performance.now() < until; turn++) {
          const all = token ? [...screens, ...memberScreens] : screens;
          const paths = turn === 0 ? open : all[(i + turn) % all.length];
          results.push(...(await Promise.all(paths.map((path) => call(path, { token })))));
          if (token) {
            results.push(await call(signedIn[turn % signedIn.length], { token }));
            results.push(
              await call(
                "/api/social/flares/load_flare_" + (1 + ((i * 31 + turn) % 6000)) + "/reaction",
                {
                  token,
                  method: "POST",
                  body: JSON.stringify({ action: "hit", on: true }),
                },
              ),
            );
          }
          await new Promise((r) => setTimeout(r, 500 + Math.random() * 1000));
        }
      }),
    );
    const times = results.map((r) => r.ms).sort((a, b) => a - b);
    const at = (q) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * q))]);
    const statuses = {};
    const slow = {};
    for (const r of results) {
      statuses[r.status] = (statuses[r.status] ?? 0) + 1;
      const key = r.method + " " + r.path.replace(/load_flare_\d+\/r/, "[id]/r");
      (slow[key] ??= []).push(r.ms);
    }
    const row = {
      users,
      requests: results.length,
      perSecond: Math.round(results.length / seconds),
      p50: at(0.5),
      p95: at(0.95),
      p99: at(0.99),
      statuses,
      failed: [
        ...new Set(
          results
            .filter(
              (r) => r.status === 0 || r.status >= 500 || (r.status >= 400 && r.status !== 429),
            )
            .map((r) =>
              [r.status, r.method, r.path.replace(/\d+/g, "N"), r.text.slice(0, 80)].join(" "),
            ),
        ),
      ].slice(0, 12),
      slowest: Object.entries(slow)
        .map(([k, v]) => [k, Math.round(v.sort((a, b) => a - b)[Math.floor(v.length * 0.95)])])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5),
    };
    summary.push(row);
    console.log(JSON.stringify(row, null, 1));
  }
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(summary, null, 2));
  if (summary.some((row) => row.failed.length)) process.exitCode = 1;
} finally {
  agent.destroy();
  await worker.close();
}
