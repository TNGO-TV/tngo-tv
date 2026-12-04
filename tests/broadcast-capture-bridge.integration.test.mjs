import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { captureBridgeFixture as fixture } from "./support/broadcast-capture-bridge-fixture.mjs";
import { executeSupervisedBroadcastCapture } from "../scripts/lib/broadcast-capture-executor.mjs";

test("actual protected route retains exact originals before supervised sink writes and source EOF", async (t) => {
  const f = await fixture(t),
    data = Buffer.alloc(1024 * 1024 + 27, 0x46),
    writes = [];
  f.controls.lostPut = true;
  const result = await executeSupervisedBroadcastCapture({
    coordinator: f.client,
    claim: f.claim,
    spoolRoot: f.directory,
    source: Readable.from([data]),
    openSink: async () => ({
      write: async (bytes) => {
        const last = f.raw
          .prepare(
            "SELECT body_json FROM broadcast_capture_receipts WHERE session_id=? ORDER BY receipt_index DESC LIMIT 1",
          )
          .get(f.claim.sessionId);
        const receipt = JSON.parse(last.body_json);
        assert.equal(receipt.kind, "original_segment");
        const remote = [...f.objects].find(([key]) => key.endsWith(receipt.file));
        assert.deepEqual(remote[1], bytes);
        writes.push(Buffer.from(bytes));
      },
      close: async () => {},
      abort: async () => {},
    }),
  });
  assert.deepEqual(Buffer.concat(writes), data);
  assert.equal(result.status, "source_eof");
  assert.equal(result.providerDeliveryVerified, false);
  assert.equal(f.objects.size, 8); // 6 receipts + 2 original segments
});
for (const scenario of ["revoked", "changed-event", "storage-failure"]) {
  test(`actual route ${scenario} stops forwarding and retains local originals`, async (t) => {
    const f = await fixture(t);
    let writes = 0;
    if (scenario === "storage-failure") f.controls.failPut = true;
    await assert.rejects(
      executeSupervisedBroadcastCapture({
        coordinator: f.client,
        claim: f.claim,
        spoolRoot: f.directory,
        source: Readable.from([Buffer.alloc(1024 * 1024 + 31, 7)]),
        openSink: async () => ({
          write: async () => {
            writes++;
            if (scenario === "revoked")
              f.raw.exec("UPDATE organization_memberships SET status='revoked'");
            else f.changeEvent("status='error'");
          },
          close: async () => {},
          abort: async () => {},
        }),
      }),
      /CAPTURE_EXECUTOR_INTERRUPTED/,
    );
    assert.equal(writes, scenario === "storage-failure" ? 0 : 1);
    const boundary = await f.storage.readJournalBoundary({
      id: f.claim.sessionId,
      ...f.raw
        .prepare("SELECT * FROM broadcast_capture_sessions WHERE id=?")
        .get(f.claim.sessionId),
    });
    assert.ok(boundary.completeReceipts >= 1);
  });
}
test("machine endpoint rejects browser credentials, origin, injected scope, and cross-session writes", async (t) => {
  const f = await fixture(t);
  for (const headers of [
    { authorization: "Bearer wrong" },
    { origin: "https://tngo.tv" },
    { cookie: "session=owner" },
    { "content-encoding": "gzip" },
  ])
    assert.equal(
      (await f.post({ action: "inspect", sessionId: f.claim.sessionId }, headers)).status,
      401,
    );
  assert.equal(
    (await f.post({ action: "inspect", sessionId: f.claim.sessionId, actor: f.owner })).status,
    409,
  );
  f.env.TNGO_BROADCAST_CAPTURE_ENABLED = "false";
  assert.equal((await f.post({ action: "inspect", sessionId: f.claim.sessionId })).status, 503);
});
test("immutable remote custody rejects changed replay bytes and lost authority during readback", async (t) => {
  const f = await fixture(t);
  await f.spool(f.claim, { data: Buffer.from("retained original") });
  let current = await f.client.acceptReceipt({ ...f.mutation(f.claim), receiptIndex: 1 });
  current = await f.client.acceptReceipt({ ...f.mutation(current), receiptIndex: 2 });
  const stored = [...f.objects.keys()].find((key) => key.endsWith("segments/00000001.bin"));
  const original = Buffer.from(f.objects.get(stored));
  f.objects.set(stored, Buffer.from("corrupt"));
  await assert.rejects(
    f.client.acceptReceipt({ ...f.mutation(current), receiptIndex: 2 }),
    /CAPTURE_CLIENT_UNAVAILABLE/,
  );
  f.objects.set(stored, original);
  f.controls.onGet = () => f.raw.exec("UPDATE organization_memberships SET status='revoked'");
  await assert.rejects(
    f.client.acceptReceipt({ ...f.mutation(current), receiptIndex: 3 }),
    /CAPTURE_CLIENT_UNAVAILABLE/,
  );
  assert.deepEqual(f.objects.get(stored), original);
});
