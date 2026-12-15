import assert from "node:assert/strict";
import test from "node:test";
import { loadDirector } from "./helpers/director-loader.mjs";
const { directorOpliRequest } = await loadDirector("lib/server/director-opli.ts");
const hash = "a".repeat(64);
function fixture() {
  let version = "render_1",
    tenant = "tenant_a",
    malformed = false;
  const calls = [];
  const service = {
    fetch: async (request) => {
      const url = new URL(request.url);
      calls.push({ path: url.pathname, headers: Object.fromEntries(request.headers) });
      if (url.pathname === "/scope") return Response.json({ tenantId: tenant, mode: "offline" });
      if (url.pathname === "/api/projects/project_1")
        return Response.json({
          project: { id: "project_1", title: "Synthetic editorial", tenant_id: tenant },
          job: {
            state: "done",
            id: version,
            version,
            approval: null,
            attempts: 1,
            review_state: "ready_for_review",
            publication_state: "unapproved",
            review_artifacts: { "pilot-landscape.mp4": hash },
          },
          cuts: [],
          originals: [],
          private_value: "must-not-reach-browser",
        });
      if (url.pathname === "/api/projects/project_1/review")
        return Response.json({
          purpose: "review",
          mode: "offline",
          review_state: "ready_for_review",
          tenant_id: tenant,
          project_id: "project_1",
          version,
          artifact: "pilot-landscape.mp4",
          sha256: hash,
          expires_at: Math.floor(Date.now() / 1000) + 120,
          url: malformed
            ? "https://external.invalid/private?token=upstream.secret.signature"
            : `/api/projects/project_1/review/${version}/files/pilot-landscape.mp4?token=upstream.secret.signature`,
        });
      if (url.pathname.includes("/review/")) {
        if (!url.pathname.includes(`/${version}/`)) return new Response(null, { status: 409 });
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 206,
          headers: {
            "content-type": "video/mp4",
            "content-range": "bytes 0-2/20",
            "accept-ranges": "bytes",
            "content-length": "3",
            "set-cookie": "never=browser",
            location: "https://external.invalid",
          },
        });
      }
      return new Response(null, { status: 404 });
    },
  };
  const principal = "org_tngo:account_a";
  const request = (path, body, p = principal, headers = {}) =>
    directorOpliRequest(
      new Request(`http://localhost/api/studio/director/opli${path}`, {
        ...(body
          ? {
              method: "POST",
              body: JSON.stringify(body),
              headers: { "content-type": "application/json", ...headers },
            }
          : { headers }),
      }),
      service,
      p,
    );
  const review = () =>
    request("/projects/project_1/review", {
      version,
      artifact: "pilot-landscape.mp4",
      sha256: hash,
    });
  return {
    request,
    review,
    calls,
    mutate: (value) => {
      if (value.version) version = value.version;
      if (value.tenant) tenant = value.tenant;
      if (value.malformed) malformed = true;
    },
  };
}
test("review boundary keeps signed URLs and tenant metadata private and streams ranges without sensitive headers", async () => {
  const f = fixture();
  const detail = await (await f.request("/projects/project_1")).text();
  assert.doesNotMatch(detail, /tenant_a|must-not-reach-browser/);
  const response = await f.review();
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.doesNotMatch(text, /token|upstream|tenant_a/);
  const grant = JSON.parse(text);
  const path = grant.url.replace("/api/studio/director/opli", "");
  const media = await f.request(path, null, undefined, {
    range: "bytes=0-2",
    cookie: "browser=ignored",
    authorization: "Bearer ignored",
  });
  assert.equal(media.status, 206);
  assert.equal(media.headers.get("content-range"), "bytes 0-2/20");
  assert.equal(media.headers.get("set-cookie"), null);
  assert.equal(media.headers.get("location"), null);
  assert.equal(media.headers.get("referrer-policy"), "no-referrer");
  assert.deepEqual([...new Uint8Array(await media.arrayBuffer())], [1, 2, 3]);
  assert.equal(f.calls.at(-1).headers.cookie, undefined);
  assert.equal(f.calls.at(-1).headers.authorization, undefined);
  assert.equal((await f.request(path, null, "org_tngo:account_b")).status, 404);
  f.mutate({ tenant: "tenant_b" });
  assert.equal((await f.request(path)).status, 404);
});
test("stale handles have no fallback; arbitrary paths, grants and payload fields fail closed", async () => {
  const f = fixture();
  const grant = await (await f.review()).json();
  f.mutate({ version: "render_2" });
  assert.equal((await f.request(grant.url.replace("/api/studio/director/opli", ""))).status, 409);
  assert.equal(
    (await f.request("/projects/project_1/versions/render_1/files/pilot.mp4")).status,
    404,
  );
  assert.equal(
    (
      await f.request("/projects/project_1/review", {
        version: "render_2",
        artifact: "pilot-landscape.mp4",
        sha256: hash,
        tenant_id: "tenant_b",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await f.request("/projects/project_1/review", {
        version: "render_2",
        artifact: "pilot-landscape.mp4",
        sha256: "0".repeat(64),
      })
    ).status,
    409,
  );
  f.mutate({ malformed: true });
  assert.equal((await f.review()).status, 503);
});
