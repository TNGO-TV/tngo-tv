import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { X509Certificate, createHash } from "node:crypto";
import assert from "node:assert/strict";
import { publicWorker } from "./public-worker.mjs";
import {
  isolatedTriggerIssuer,
  triggerFixtureLogin,
} from "../support/trigger-identity-fixture.mjs";

/** Built app + actual native Durable Object, with one local-only OIDC issuer.
 * Browser canonical URLs resolve only to the disposable TLS workerd listener.
 * No SDK/window globals, acceptance cookies, identity headers or app auth stubs.
 */
export async function triggerWorker(t, subjects = ["fixture_member"], extra = {}) {
  const issuer = isolatedTriggerIssuer(subjects),
    origin = "https://tngo.tv";
  const outboundCalls = [];
  const tls = await mkdtemp(join(tmpdir(), "tngo-trigger-tls-"));
  t.after(() => rm(tls, { recursive: true, force: true }));
  execFileSync(
    "openssl",
    [
      "req",
      "-new",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      join(tls, "key.pem"),
      "-out",
      join(tls, "cert.pem"),
      "-subj",
      "/CN=tngo.tv",
      "-addext",
      "subjectAltName=DNS:tngo.tv,IP:127.0.0.1",
      "-days",
      "1",
    ],
    { stdio: "ignore", timeout: 15000 },
  );
  const httpsCert = await readFile(join(tls, "cert.pem"), "utf8"),
    httpsKey = await readFile(join(tls, "key.pem"), "utf8");
  const spki = createHash("sha256")
    .update(new X509Certificate(httpsCert).publicKey.export({ type: "spki", format: "der" }))
    .digest("base64");
  const runtime = await publicWorker(
    t,
    { ...issuer.bindings, ...extra.bindings },
    process.cwd(),
    async (request) => {
      const target = new URL(request.url);
      outboundCalls.push({ origin: target.origin, path: target.pathname, method: request.method });
      if (new URL(request.url).origin === issuer.issuer) return issuer.fetch(request);
      if (extra.outbound) return extra.outbound(request);
      throw Error("Unexpected outbound origin in isolated fixture: " + new URL(request.url).origin);
    },
    {
      seedDatabase: extra.seedDatabase,
      resourceTmpPath: extra.resourceTmpPath,
      https: true,
      httpsCert,
      httpsKey,
      exports: {
        TriggerAuthState: { type: "durable-object", storage: "sqlite" },
        ...extra.exports,
      },
      env: {
        TRIGGER_AUTH_STATE: { type: "durable-object", worker: "", exportName: "TriggerAuthState" },
        ...extra.env,
      },
    },
  );
  const dispatch = async (request) =>
    runtime.dispatchFetch(request.url, {
      method: request.method,
      headers: Object.fromEntries(request.headers),
      redirect: "manual",
      ...(["GET", "HEAD"].includes(request.method) ? {} : { body: await request.arrayBuffer() }),
    });
  async function configure(context, sub = null) {
    if (sub) {
      const session = await triggerFixtureLogin(dispatch, issuer, sub);
      const at = session.cookie.indexOf("=");
      await context.addCookies([
        {
          name: session.cookie.slice(0, at),
          value: session.cookie.slice(at + 1),
          url: origin,
          httpOnly: true,
          secure: true,
          sameSite: "Lax",
        },
      ]);
    }
  }
  // Native API dispatch for test-side assertions. Auth cookies are those minted by the app.
  async function api(context, path, { method = "GET", headers = {}, data } = {}) {
    assert.equal(new URL(path, origin).origin, origin);
    const cookies = (await context.cookies(origin)).map((c) => `${c.name}=${c.value}`).join("; ");
    const response = await runtime.dispatchFetch(new URL(path, origin).href, {
      method,
      redirect: "manual",
      headers: {
        cookie: cookies,
        ...(data === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    const body = Buffer.from(await response.arrayBuffer());
    return {
      ok: () => response.ok,
      status: () => response.status,
      headers: () => Object.fromEntries(response.headers),
      body: async () => body,
      text: async () => body.toString(),
      json: async () => JSON.parse(body.toString()),
    };
  }
  const localOrigin = new URL((await runtime.ready).origin);
  assert.equal(localOrigin.hostname, "127.0.0.1");
  assert.equal(localOrigin.protocol, "https:");
  const browserOptions = {
    args: [
      "--ignore-certificate-errors-spki-list=" + spki,
      "--no-proxy-server",
      "--host-resolver-rules=MAP tngo.tv 127.0.0.1:" + localOrigin.port + ", MAP * ~NOTFOUND",
    ],
  };
  return { runtime, issuer, origin, configure, api, dispatch, browserOptions, outboundCalls };
}
