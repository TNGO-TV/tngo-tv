import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { dispatchNextBroadcastCapture } from "../scripts/lib/broadcast-capture-dispatcher.mjs";
import { captureBridgeFixture } from "./support/broadcast-capture-bridge-fixture.mjs";

test("outbound pending dispatch runs exact reserved source and custody-bound start once", async (t) => {
  const f = await captureBridgeFixture(t, { control: true });
  let closed = 0,
    writes = 0;
  const options = {
    token: f.env.TNGO_BROADCAST_CAPTURE_TOKEN,
    spoolRoot: f.directory,
    fetcher: (url, init) => f.route.POST(new Request(url, init)),
    openIngress: async ({ claim }) => {
      assert.equal(claim.sessionId, f.claim.sessionId);
      return {
        source: Readable.from([Buffer.alloc(517, 9)]),
        close: async () => {
          closed++;
        },
      };
    },
    createSinkFactory:
      ({ coordinator, claim }) =>
      async () => ({
        write: async (bytes) => {
          writes++;
          const state = await coordinator.inspect(claim.sessionId);
          assert.equal(state.retainedBytes, bytes.length);
          assert.deepEqual(f.providerCalls, ["start"]);
        },
        close: async () => {},
        abort: async () => {},
      }),
  };
  const result = await dispatchNextBroadcastCapture(options);
  assert.equal(result.dispatched, true);
  assert.equal(result.status, "source_eof");
  assert.equal(result.transportStopped, true);
  assert.deepEqual(f.providerCalls, ["start", "stop"]);
  assert.equal(writes, 1);
  assert.equal(closed, 1);
  assert.deepEqual(await dispatchNextBroadcastCapture(options), { dispatched: false });
  assert.equal(closed, 1);
});
test("authority loss while opening native ingress closes it without delivery or replay", async (t) => {
  const f = await captureBridgeFixture(t, { control: true });
  let closed = 0;
  await assert.rejects(
    dispatchNextBroadcastCapture({
      token: f.env.TNGO_BROADCAST_CAPTURE_TOKEN,
      spoolRoot: f.directory,
      fetcher: (url, init) => f.route.POST(new Request(url, init)),
      openIngress: async () => {
        f.raw.exec("UPDATE organization_memberships SET status='revoked'");
        return {
          source: Readable.from([Buffer.from("unforwarded")]),
          close: async () => {
            closed++;
          },
        };
      },
      createSinkFactory: () => {
        throw Error("must never open sink");
      },
    }),
  );
  assert.equal(closed, 1);
  assert.deepEqual(f.providerCalls, []);
});
for (const body of [
  { reservation: { sessionId: "invalid" } },
  { reservation: null, extra: true },
  null,
]) {
  test(
    "malformed pending response cannot start native ingress " + JSON.stringify(body),
    async () => {
      let opened = false;
      await assert.rejects(
        dispatchNextBroadcastCapture({
          token: "a".repeat(64),
          spoolRoot: "/unused",
          fetcher: async () => Response.json(body),
          openIngress: async () => {
            opened = true;
          },
        }),
        /CAPTURE_DISPATCH_UNAVAILABLE/,
      );
      assert.equal(opened, false);
    },
  );
}

test("lost ready response stops the owned transport and preserves exact original custody", async (t) => {
  const f = await captureBridgeFixture(t, { control: true });
  let closed = 0,
    readyReplies = 0;
  await assert.rejects(
    dispatchNextBroadcastCapture({
      token: f.env.TNGO_BROADCAST_CAPTURE_TOKEN,
      spoolRoot: f.directory,
      fetcher: async (url, init) => {
        const response = await f.route.POST(new Request(url, init));
        if (JSON.parse(init.body).action === "ready" && response.ok) {
          readyReplies++;
          throw Error("synthetic lost ready reply");
        }
        return response;
      },
      openIngress: async () => ({
        source: Readable.from([Buffer.from("retained before lost response")]),
        close: async () => {
          closed++;
        },
      }),
      createSinkFactory: () => {
        return async () => {
          throw Error("must not open provider sink after lost ready response");
        };
      },
    }),
  );
  assert.equal(readyReplies, 1);
  assert.equal(closed, 1);
  assert.deepEqual(f.providerCalls, ["start", "stop"]);
  assert.equal(f.raw.prepare("SELECT status FROM broadcast_events").get().status, "stopped");
  assert.ok([...f.objects.keys()].some((k) => k.endsWith("segments/00000001.bin")));
  assert.equal(
    f.raw.prepare("SELECT status FROM broadcast_capture_sessions").get().status,
    "interrupted",
  );
});

test("explicit dispatch stop replay does not call provider again or erase source EOF", async (t) => {
  const f = await captureBridgeFixture(t, { control: true });
  await dispatchNextBroadcastCapture({
    token: f.env.TNGO_BROADCAST_CAPTURE_TOKEN,
    spoolRoot: f.directory,
    fetcher: (url, init) => f.route.POST(new Request(url, init)),
    openIngress: async () => ({
      source: Readable.from([Buffer.from("source retained")]),
      close: async () => {},
    }),
    createSinkFactory: () => async () => ({
      write: async () => {},
      close: async () => {},
      abort: async () => {},
    }),
  });
  assert.equal((await f.client.stop()).transportStopped, true);
  assert.deepEqual(f.providerCalls, ["start", "stop"]);
  assert.equal(
    f.raw.prepare("SELECT status FROM broadcast_capture_sessions").get().status,
    "source_eof",
  );
});

test("late dispatcher cleanup cannot disable a newer start claim on the same event", async (t) => {
  const f = await captureBridgeFixture(t, { control: true });
  f.raw
    .prepare(
      "INSERT INTO broadcast_operation_claims (id,idempotency_key,organization_id,event_id,action,expected_event_version,request_sha256,outcome_status,created_by,created_at) VALUES ('newer_capture_claim','newer_capture_start','org_tngo',?,'start',2,?,'claimed',?,'later')",
    )
    .run(f.eventId, "f".repeat(64), f.owner);
  await assert.rejects(f.client.stop(), /CAPTURE_CLIENT_UNAVAILABLE/);
  assert.deepEqual(f.providerCalls, []);
});
