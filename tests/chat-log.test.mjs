/** The message log in the real Workers runtime, on real storage on disk. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";

test("sealed messages survive a restart and are deleted once everyone has them", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "tngo-chat-log-"));
  const { outputText } = ts.transpileModule(readFileSync("lib/server/chat-log.ts", "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  const config = {
    name: "chat-log-test",
    manifest: scriptManifest(
      // Only the class is an entry point, as in worker/index.ts.
      outputText.replace("export const CHAT_TTL_MS", "const CHAT_TTL_MS") +
        "\nexport default {fetch(request,env){return env.LOG.getByName('chat.1').fetch(request)}};",
    ),
    exports: { ChatLog: { type: "durable-object", storage: "sqlite" } },
    env: { LOG: { type: "durable-object", worker: "chat-log-test", exportName: "ChatLog" } },
  };
  let worker = createWorker(config, { resourcePersistencePath: folder });
  t.after(async () => {
    await worker.dispose();
    await rm(folder, { recursive: true, force: true });
  });
  const restart = async () => {
    await worker.dispose();
    worker = createWorker(config, { resourcePersistencePath: folder });
  };
  const call = async (command, status = 200) => {
    const response = await worker.dispatchFetch("https://chat-log.internal/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(command),
    });
    const answer = await response.json();
    assert.equal(response.status, status, JSON.stringify(answer));
    return answer;
  };
  const [ana, ben] = ["a", "b"].map((letter) => letter.repeat(64));
  await call({
    action: "change",
    device: ana,
    epoch: 0,
    body: "Y2hhbmdl",
    info: "aW5mbw==",
    welcome: "d2VsY29tZQ==",
    added: [ben],
    removed: [],
    joining: false,
  });
  const sealed = Buffer.from("sealed-message-on-disk").toString("base64");
  const message = { action: "message", device: ana, epoch: 1, id: "m1", body: sealed };
  const { seq } = await call(message);
  await restart();
  // Sent again because the answer got lost: still one message.
  assert.equal((await call(message)).seq, seq);
  // Made for a stage of the chat that has passed.
  await call({ ...message, id: "m2", epoch: 0 }, 409);

  const first = await call({ action: "read", device: ben, after: null });
  assert.equal(first.welcome, "d2VsY29tZQ==");
  const read = await call({ action: "read", device: ben, after: first.after });
  assert.deepEqual(
    read.entries.map((entry) => entry.body),
    [sealed],
  );
  await call({ action: "read", device: ana, after: seq });
  await call({ action: "read", device: ben, after: seq });
  await restart();
  assert.deepEqual((await call({ action: "read", device: ben, after: seq })).entries, []);
});
