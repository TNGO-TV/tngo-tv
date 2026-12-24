// The isolated service for the member journeys (chat and film): the real built website on this machine
// with two made-up members. The phone is one of them. This script is the other: it runs the same chat code and
// encryption core, and answers every message it can open.
// Usage (from the repository root, after npm run build): node mobile/e2e/chat-service.mjs <key> <cert> <port>
import { readFile } from "node:fs/promises";
import https from "node:https";
import { chatWorker } from "../../tests/helpers/chat-worker.mjs";
import { controls, filmPage, seedFilm, storeTrailer, stream } from "./film.mjs";
import { seedShows, storeShowPhotos } from "./show.mjs";
import { chatClient, exchange, memoryStore } from "../../tests/support/chat-fixture.mjs";

const [key, cert, port] = process.argv.slice(2);
// Any value offers the choice on an iPhone. Nothing here can reach Apple.
const alerts = {
  TNGO_ALERTS_IOS_KEY: "journeys",
  TNGO_ALERTS_IOS_KEY_ID: "journeys",
  TNGO_ALERTS_IOS_TEAM_ID: "journeys",
};
const worker = await chatWorker(
  { TNGO_E2EE_ENABLED: "true", ...alerts },
  {
    pages: [filmPage],
    seedDatabase: (db) => {
      seedFilm(db);
      seedShows(db, { onAir: true });
    },
  },
);
await storeTrailer(worker);
await storeShowPhotos(worker);
controls();
const token = (name) => worker.issuer.token("user_fixture" + name);

const friend = chatClient.createChatClient({
  profile: "fixture_peer",
  label: "Friend",
  core: exchange,
  store: memoryStore(),
  randomId: () => crypto.randomUUID(),
  async request(input) {
    const response = await worker.runtime.dispatchFetch(worker.origin + "/api/social/chat", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + token("peer") },
      body: JSON.stringify(input),
    });
    const answer = await response.json();
    if (!response.ok) throw Object.assign(new Error(answer.error), { code: answer.error });
    return answer;
  },
});
await friend.enroll();
const answered = new Set();
async function answer() {
  try {
    await friend.sync();
    for (const chat of await friend.chats()) {
      for (const message of (await friend.history(chat.id)).items) {
        if (message.kind !== "text" || message.profile === "fixture_peer") continue;
        if (answered.has(message.id)) continue;
        answered.add(message.id);
        await friend.send(chat.id, "Friend read: " + message.body);
        console.log("answered a message");
      }
    }
  } catch (error) {
    console.log("friend waits:", error.message);
  }
  setTimeout(answer, 1500);
}
void answer();

https
  .createServer(
    { key: await readFile(key), cert: await readFile(cert) },
    async (request, response) => {
      const url = new URL(request.url, "https://tngo.tv");
      if (await stream(request, response)) return;
      if (url.pathname === "/journey-token") return response.end(token("social"));
      try {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const headers = { ...request.headers };
        for (const name of ["host", "connection", "content-length", "transfer-encoding"])
          delete headers[name];
        const reply = await worker.runtime.dispatchFetch(url.href, {
          method: request.method,
          headers,
          redirect: "manual",
          ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
        });
        const body = Buffer.from(await reply.arrayBuffer());
        const kept = Object.fromEntries(reply.headers);
        delete kept["content-encoding"];
        delete kept["transfer-encoding"];
        response.writeHead(reply.status, { ...kept, "content-length": body.length });
        response.end(body);
        console.log(reply.status, request.method, url.pathname);
      } catch (error) {
        console.log("failed", request.method, url.pathname, error.message);
        response.destroy();
      }
    },
  )
  .listen(Number(port), "0.0.0.0", () => console.log("ready"));
