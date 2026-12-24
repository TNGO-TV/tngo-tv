/** Social chat end to end without a network: the real encryption core, the real
 * client, the real server code on a real SQLite database and message log. */
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { d1Fixture, loadD1Module } from "./academy-d1-fixture.mjs";
import { exchange, initSync } from "../../lib/client/chat-core/core.js";
import { CHAT_CORE } from "../../lib/client/chat-core/release.ts";
import * as chatClient from "../../lib/domain/chat-client.ts";

const wasm = readFileSync(new URL("../../public" + CHAT_CORE.path, import.meta.url));
initSync({ module: wasm });
export { chatClient, exchange, wasm, CHAT_CORE };

/** The part of Durable Object storage the log uses, on SQLite in memory. */
export function logStorage() {
  const db = new DatabaseSync(":memory:");
  let alarm = null;
  return {
    db,
    sql: {
      exec(query, ...values) {
        const rows = db.prepare(query).all(...values);
        return { toArray: () => rows.map((row) => ({ ...row })) };
      },
    },
    transactionSync(action) {
      db.exec("BEGIN");
      try {
        const result = action();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    async setAlarm(at) {
      alarm = at;
    },
    async getAlarm() {
      return alarm;
    },
  };
}

/** A device's storage. `failNext` makes one save fail, as a full disk would. */
export function memoryStore() {
  let values = new Map(),
    queue = Promise.resolve();
  const store = {
    failNext: false,
    exclusive(action) {
      const run = queue.then(action);
      queue = run.catch(() => {});
      return run;
    },
    async read(key) {
      return values.get(key) ?? null;
    },
    async commit(changes) {
      if (store.failNext) {
        store.failNext = false;
        throw new Error("disk full");
      }
      for (const [key, value] of changes)
        if (value === null) values.delete(key);
        else values.set(key, value);
    },
    /** A copy of everything on the device, as a thief would take it. */
    copy: () => new Map(values),
    restore(copy) {
      values = new Map(copy);
    },
    get values() {
      return values;
    },
  };
  return store;
}

let counter = 0;
export const randomId = () => "id-" + ++counter + "-" + globalThis.crypto.randomUUID();

export async function chatFixture(t, people = ["ana", "ben", "cat"]) {
  const f = await d1Fixture(t);
  for (const id of people)
    f.raw
      .prepare(
        "INSERT INTO social_profiles(id,account_user_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",
      )
      .run(id, "account-" + id, id, "2026-12-01", "2026-12-01");
  for (const a of people)
    for (const b of people)
      if (a !== b) f.raw.prepare("INSERT INTO social_follows VALUES(?,?,'2026-12-01')").run(a, b);
  f.raw
    .prepare(
      "INSERT INTO events(id,name,date,published,updated_at,updated_by) VALUES('expo','Expo','2027-01-05',1,'2026-12-01','test')",
    )
    .run();
  const noble = { ml_dsa44, sha256, bytesToHex };
  const alerts = [];
  const server = await loadD1Module("lib/server/chat.ts", {
    ...f.deps,
    ...noble,
    socialLimit: async () => {},
    sendAlert: (...alert) => alerts.push(alert),
  });
  const { ChatLog } = await loadD1Module("lib/server/chat-log.ts");
  const logs = new Map();
  const namespace = {
    getByName(name) {
      if (!logs.has(name)) {
        const storage = logStorage();
        logs.set(name, { storage, log: new ChatLog({ storage }) });
      }
      return logs.get(name).log;
    },
  };
  const clock = { offset: 0 };
  const seen = [];
  /** One device of one person. `net` can drop requests or answers. */
  function device(profile, store = memoryStore()) {
    const net = { before: null, after: null };
    const client = chatClient.createChatClient({
      profile,
      label: "Test device",
      core: exchange,
      store,
      randomId,
      now: () => Date.now() + clock.offset,
      async request(input) {
        const wire = JSON.stringify(input);
        seen.push(wire);
        const action = input.signed ? JSON.parse(input.signed).action : "";
        await net.before?.(action);
        const answer = await server.handleChatCommand(profile, JSON.parse(wire), namespace);
        await net.after?.(action);
        return structuredClone(answer);
      },
    });
    return { client, store, net, profile };
  }
  async function enrolled(profile) {
    const d = device(profile);
    d.id = await d.client.enroll();
    return d;
  }
  const texts = async (d, chat, pages = 50) =>
    (await d.client.history(chat, pages)).items
      .filter((item) => item.kind === "text")
      .map((item) => item.body);
  const notices = async (d, chat) =>
    (await d.client.history(chat, 50)).items
      .filter((item) => item.kind === "notice")
      .map((item) => item.body);
  const load = (file, deps) => loadD1Module(file, { ...f.deps, ...noble, ...deps });
  return {
    ...f,
    load,
    server,
    alerts,
    logs,
    namespace,
    seen,
    clock,
    device,
    enrolled,
    texts,
    notices,
  };
}
