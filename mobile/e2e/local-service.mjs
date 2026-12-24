// The isolated service the emulator journeys run against: the real built website on this machine,
// with synthetic records. The emulator's own DNS answers "tngo.tv" with this machine and nothing
// else, so the app under test is the same code people install and cannot reach the live site.
// While the file named by JOURNEYS_SLOW exists, every answer waits 1.5 seconds.
// Usage (from the repository root, after npm run build): node mobile/e2e/local-service.mjs <key> <cert> <port>
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import https from "node:https";
import { setTimeout as wait } from "node:timers/promises";
import { controls, filmPage, seedFilm, storeTrailer, stream } from "./film.mjs";
import { seedShows, storeShowPhotos } from "./show.mjs";
import { startCheckerWorker } from "../../tests/helpers/trigger-page-worker.mjs";

const [key, cert, port] = process.argv.slice(2);
const worker = await startCheckerWorker(
  process.cwd(),
  [{ route: "/watch", signedOut: true, fixture: "tests/fixtures/pages/app-load.sql" }, filmPage],
  {},
  {
    // As on the live site, a free viewer has to pass a human check. Nothing here can pass it.
    bindings: { TURNSTILE_SECRET_KEY: "journeys-never-verified" },
    seedDatabase: async (db) => {
      seedFilm(db);
      seedShows(db, { onAir: false });
      const event = JSON.parse(
        await readFile(new URL("./fixtures/event.json", import.meta.url), "utf8"),
      );
      db.exec("DELETE FROM events");
      db.prepare(
        "INSERT INTO events (id,date,name,discipline,location,image,link,published,version,updated_at,updated_by) VALUES ('community-gathering',date('now'),?,'PRS',?,'','https://tngo.tv/calendar',1,1,datetime('now'),'fixture')",
      ).run(event.name, event.location);
      // Dated today, so it is the first story on Home.
      db.exec(
        "UPDATE news_articles SET headline='Journey article',edition_date=date('now'),published_at=strftime('%Y-%m-%dT00:00:00.000Z','now') WHERE slug='load-article-1'",
      );
    },
  },
);
await storeTrailer(worker);
await storeShowPhotos(worker);
const server = https.createServer(
  { key: await readFile(key), cert: await readFile(cert) },
  async (request, response) => {
    const url = new URL(request.url, "https://tngo.tv");
    if (await stream(request, response)) return;
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const headers = { ...request.headers };
      for (const name of ["host", "connection", "content-length", "transfer-encoding"])
        delete headers[name];
      const answer = await worker.runtime.dispatchFetch(url.href, {
        method: request.method,
        headers,
        redirect: "manual",
        cf: { country: "US", asn: 7922 },
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      });
      const body = Buffer.from(await answer.arrayBuffer());
      const reply = Object.fromEntries(answer.headers);
      const slow = process.env.JOURNEYS_SLOW && existsSync(process.env.JOURNEYS_SLOW);
      if (slow) await wait(1500);
      delete reply["content-encoding"];
      delete reply["transfer-encoding"];
      response.writeHead(answer.status, { ...reply, "content-length": body.length });
      response.end(body);
      console.log(answer.status, request.method, url.pathname, slow ? "slow" : "");
    } catch (error) {
      console.log("failed", request.method, url.pathname, error.message);
      response.destroy();
    }
  },
);
const listen = (done) => server.listen(Number(port), "0.0.0.0", done);
listen(() => console.log("ready"));
// Without a connection the phone is refused at once. An iPhone repeats a dropped request for ever.
controls((online) => {
  if (online === server.listening) return;
  if (online) return void listen();
  server.close();
  server.closeAllConnections();
});
