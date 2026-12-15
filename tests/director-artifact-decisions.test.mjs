import assert from "node:assert/strict";
import test from "node:test";
import { loadDirector } from "./helpers/director-loader.mjs";
const { parseArtifactCatalog } = await loadDirector("lib/client/director-artifacts.ts");
const { createOpliDirectorClient } = await loadDirector("lib/client/director-opli.ts");
const { directorOpliRequest } = await loadDirector("lib/server/director-opli.ts");
const hash = "a".repeat(64),
  manifest = "b".repeat(64);
function catalog() {
  return {
    contract: "studio.artifact-review.v1",
    tenant_id: "private_tenant",
    project_id: "project_1",
    role: "reviewer",
    can_decide: true,
    version: "render_1",
    manifest_sha256: manifest,
    artifacts: [
      { artifact: "pilot-rev-landscape.mp4", sha256: hash, kind: "episode", decision: null },
    ],
  };
}
function event(body) {
  return {
    ...body,
    id: "c".repeat(32),
    tenant_id: "private_tenant",
    project_id: "project_1",
    role: "reviewer",
    kind: "episode",
    decided_at: 1234,
    previous_decision_id: body.expected_decision_id,
  };
}
test("artifact catalog validates exact version, manifest and independent file event while removing tenant metadata", () => {
  const raw = catalog();
  raw.artifacts[0].decision = event({
    version: raw.version,
    manifest_sha256: manifest,
    artifact: raw.artifacts[0].artifact,
    sha256: hash,
    decision: "approve",
    request_id: "request_1",
    expected_decision_id: null,
  });
  assert.doesNotMatch(
    JSON.stringify(parseArtifactCatalog(raw, "project_1", "render_1")),
    /tenant_id|private_tenant|expected_decision_id/,
  );
  assert.throws(() => parseArtifactCatalog(raw, "project_1", "render_2"), /Refresh/);
  for (const field of ["version", "manifest_sha256", "artifact", "sha256", "kind"]) {
    const invalid = structuredClone(raw);
    invalid.artifacts[0].decision[field] = "wrong";
    assert.throws(() => parseArtifactCatalog(invalid, "project_1", "render_1"), /does not match/);
  }
  const invented = catalog();
  invented.artifacts[0].artifact = "imaginary-product.mp4";
  assert.throws(
    () => parseArtifactCatalog(invented, "project_1", "render_1"),
    /Invalid current artifact/,
  );
});
test("client binds decisions exactly and reconciles a lost response without replay", async () => {
  const current = catalog(),
    calls = [];
  const client = createOpliDirectorClient(async (path, init) => {
    calls.push({ path, init });
    if (init.method === "POST") {
      const body = JSON.parse(init.body);
      current.artifacts[0].decision = event(body);
      throw new Error("Lost response after committed write");
    }
    return Response.json(current);
  });
  const result = await client.decideArtifact(
    parseArtifactCatalog(current, "project_1", "render_1"),
    current.artifacts[0].artifact,
    "request_changes",
  );
  assert.equal(result.artifacts[0].decision.decision, "request_changes");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init.credentials, "same-origin");
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(
    { ...body, request_id: "generated" },
    {
      version: "render_1",
      manifest_sha256: manifest,
      artifact: "pilot-rev-landscape.mp4",
      sha256: hash,
      decision: "request_changes",
      request_id: "generated",
      expected_decision_id: null,
    },
  );
  assert.match(body.request_id, /^[a-f0-9-]{36}$/);
});
test("proxy rejects actor fields, tenant mismatch, stale prior event and viewer writes", async () => {
  let current = catalog(),
    writes = 0;
  const service = {
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      if (path === "/scope") return Response.json({ tenantId: "private_tenant", mode: "offline" });
      if (path.endsWith("/decisions")) {
        writes++;
        return Response.json({ decision: event(await request.json()) });
      }
      return Response.json(current);
    },
  };
  const call = (body) =>
    directorOpliRequest(
      new Request(
        "http://localhost/api/studio/director/opli/projects/project_1/artifact-reviews" +
          (body ? "/decisions" : ""),
        body
          ? {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }
          : {},
      ),
      service,
      "org:owner",
    );
  const body = {
    version: "render_1",
    manifest_sha256: manifest,
    artifact: "pilot-rev-landscape.mp4",
    sha256: hash,
    decision: "approve",
    request_id: "request_1",
    expected_decision_id: null,
  };
  assert.equal((await call({ ...body, tenant_id: "private_tenant" })).status, 422);
  assert.equal((await call({ ...body, expected_decision_id: "d".repeat(32) })).status, 409);
  assert.equal((await call({ ...body, sha256: "e".repeat(64) })).status, 409);
  current.tenant_id = "wrong_tenant";
  assert.equal((await call()).status, 503);
  current = catalog();
  current.role = "viewer";
  current.can_decide = false;
  assert.equal((await call(body)).status, 403);
  assert.equal(writes, 0);
  current = catalog();
  assert.equal((await call(body)).status, 200);
  assert.equal(writes, 1);
});
