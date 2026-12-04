import assert from "node:assert/strict";
import { timingSafeEqual } from "node:crypto";
import { load } from "../helpers/studios-fixture.mjs";
import { broadcastCaptureFixture } from "./broadcast-capture-fixture.mjs";
import { createBroadcastCaptureClient } from "../../scripts/lib/broadcast-capture-client.mjs";
export async function captureBridgeFixture(t, { control = false } = {}) {
  const f = await broadcastCaptureFixture(t, { controlDestination: control }),
    objects = new Map(),
    objectMetadata = new Map(),
    controls = { lostPut: false, failPut: false, onGet: null };
  const bucket = {
    async put(key, bytes, options) {
      assert.deepEqual(options.onlyIf, { etagDoesNotMatch: "*" });
      if (controls.failPut) throw Error("offline");
      if (!objects.has(key)) {
        objects.set(key, Buffer.from(bytes));
        objectMetadata.set(key, {
          key,
          size: bytes.length,
          version: "synthetic-object-version",
          etag: "synthetic-object-etag",
          customMetadata: { ...options.customMetadata },
        });
      }
      if (controls.lostPut) {
        controls.lostPut = false;
        throw Error("lost put response");
      }
      return { key };
    },
    async get(key) {
      const b = objects.get(key);
      if (controls.onGet) {
        const fn = controls.onGet;
        controls.onGet = null;
        fn();
      }
      return b ? { size: b.length, arrayBuffer: async () => Uint8Array.from(b).buffer } : null;
    },
  };
  const crypto = await load("lib/server/crypto.ts");
  const storage = await load("lib/server/broadcast-capture-storage.ts", crypto);
  const bridge = await load("lib/server/broadcast-capture-bridge.ts", {
    ...storage,
    ...f.helper,
    ...crypto,
  });
  const auth = await load("lib/server/media-recovery-auth.ts", { timingSafeEqual });
  const body = await load("lib/server/json-body.ts");
  const env = {
    BUCKET: bucket,
    TNGO_BROADCAST_CAPTURE_ENABLED: "true",
    TNGO_BROADCAST_CAPTURE_TOKEN: "a".repeat(64),
    TNGO_BROADCAST_CAPTURE_OWNER_EMAIL: f.owner,
  };
  const providerCalls = [],
    provider = {
      beforeStart: null,
      failStart: false,
      secret: {
        url: "rtmps://live.cloudflare.com:443/live/",
        streamKey: "synthetic_private_key_only",
      },
      beforeSecret: null,
    };
  const controlHelpers = await load("lib/server/broadcast-capture-control.ts", {
    ...bridge,
    ...crypto,
    startBroadcast: async () => {
      providerCalls.push("start");
      if (provider.beforeStart) await provider.beforeStart();
      if (provider.failStart) throw Error("synthetic provider failure");
    },
    stopAndVerifyBroadcast: async () => {
      providerCalls.push("stop");
    },
  });
  const route = await load("app/api/internal/broadcast-capture/route.ts", {
    env,
    getD1: () => f.db,
    ...bridge,
    ...auth,
    ...body,
    ...controlHelpers,
    readChannelSecret: async () => {
      if (provider.beforeSecret) await provider.beforeSecret();
      return provider.secret;
    },
  });
  const post = (value, headers = {}) =>
    route.POST(
      new Request("https://tngo.tv/api/internal/broadcast-capture", {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.TNGO_BROADCAST_CAPTURE_TOKEN,
          "content-type": "application/json",
          ...headers,
        },
        body: JSON.stringify(value),
      }),
    );
  const ownerRoute = await load("app/api/studio/broadcasts/[eventId]/route.ts", {
    env,
    getD1: () => f.db,
    ...controlHelpers,
    ...(await load("lib/domain/broadcast-control.ts")),
    ...crypto,
    requireStudioOwner: async () => ({ actor: f.owner, organizationId: "org_tngo" }),
    readBoundedJson: (request) => request.json(),
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
    channelAuditStatement: async () => f.db.prepare("SELECT 1"),
    stopAndVerifyBroadcast: async () => {
      providerCalls.push("stop");
    },
    listStreamLiveOutputs: async () => [{ uid: "fixture_output" }],
  });
  const collection = await load("app/api/studio/broadcasts/route.ts", {
    getD1: () => f.db,
    requireStudioOwner: async () => ({ actor: f.owner }),
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
  });
  const claim = await f.claim();
  const client = createBroadcastCaptureClient({
    token: env.TNGO_BROADCAST_CAPTURE_TOKEN,
    claim,
    startOnFirstSegment: control,
    spoolRoot: f.directory,
    fetcher: (url, init) => route.POST(new Request(url, init)),
  });
  return {
    ...f,
    objects,
    objectMetadata,
    controls,
    env,
    route,
    post,
    claim,
    client,
    providerCalls,
    provider,
    controlHelpers,
    ownerRoute,
    collection,
  };
}
