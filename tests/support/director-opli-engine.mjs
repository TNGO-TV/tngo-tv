import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const OPLI_HEAD = "fa805e71b42509c3ef4e44e6db4636a8438330b5";
export const ARTIFACT_OPLI_HEAD = "cf2f83497626325cbda182fe7153d167669e986f";
export const OWNER_PRINCIPAL = "org_tngo:clerk:user_fixtureowner";

/** Runs an unchanged pinned engine. Every original, render, revision and approval goes through its HTTP API. */
export async function startDirectorEngine({ artifactDecisions = false } = {}) {
  const checkout =
    process.env.TNGO_OPLI_CHECKOUT ??
    (artifactDecisions ? "/workspace/opli-a4-artifacts" : "/workspace/opli-a4-offline");
  const python = process.env.TNGO_OPLI_PYTHON ?? "/workspace/opli-a4-venv/bin/python";
  assert.equal(
    execFileSync("git", ["rev-parse", "HEAD"], { cwd: checkout, encoding: "utf8" }).trim(),
    artifactDecisions ? ARTIFACT_OPLI_HEAD : OPLI_HEAD,
  );
  assert.equal(
    execFileSync("git", ["status", "--porcelain"], { cwd: checkout, encoding: "utf8" }).trim(),
    "",
  );
  const data = await mkdtemp("/tmp/tngo-opli-review-");
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const keys = {
    editorial_a: randomBytes(32).toString("hex"),
    editorial_b: randomBytes(32).toString("hex"),
  };
  const processEnv = Object.fromEntries(
    ["PATH", "LANG", "LC_ALL", "SSL_CERT_FILE"]
      .filter((name) => process.env[name])
      .map((name) => [name, process.env[name]]),
  );
  const child = spawn(python, [resolve("scripts/acceptance/director-opli-engine.py")], {
    env: { ...processEnv, PYTHONPATH: join(checkout, "studio"), PYTHONDONTWRITEBYTECODE: "1" },
    stdio: ["pipe", "ignore", "pipe"],
  });
  // Synthetic authentication material exists only in this process and the private child pipe.
  child.stdin.end(JSON.stringify({ data, port, keys, artifactDecisions }));
  let errorOutput = "";
  child.stderr.on("data", (chunk) => {
    errorOutput = (errorOutput + chunk).slice(-4000);
  });
  const origin = `http://127.0.0.1:${port}`;
  const cookies = new Map();
  const calls = [];
  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      const timer = setTimeout(() => child.kill("SIGKILL"), 10000);
      await exited;
      clearTimeout(timer);
    }
    await rm(data, { recursive: true, force: true });
  }
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null)
        throw new Error("Pinned offline engine could not start: " + errorOutput);
      try {
        ready = (await fetch(origin + "/health")).ok;
      } catch {
        /* loopback startup */
      }
      if (ready) break;
      await delay(100);
    }
    assert.ok(ready, "Pinned offline engine ready");
    for (const tenant of Object.keys(keys)) {
      const response = await fetch(origin + "/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenant_id: tenant, key: keys[tenant] }),
        redirect: "manual",
      });
      assert.equal(response.status, 200);
      cookies.set(tenant, response.headers.get("set-cookie").split(";")[0]);
    }
    async function api(tenant, path, options = {}) {
      assert.ok(cookies.has(tenant));
      assert.match(path, /^\/api\/(?:v1\/)?projects(?:\/|$)/);
      const response = await fetch(origin + path, {
        ...options,
        headers: { ...options.headers, cookie: cookies.get(tenant) },
        redirect: "manual",
      });
      calls.push({
        method: options.method ?? "GET",
        path: path.split("?")[0],
        status: response.status,
      });
      return response;
    }
    async function jsonApi(tenant, path, body, method = "POST") {
      const response = await api(tenant, path, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 200, `${method} ${path}`);
      return response.json();
    }
    const source = join(data, "neutral-source.mp4");
    execFileSync(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=640x360:rate=30:duration=4",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=240:duration=4",
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        source,
      ],
      { stdio: "pipe" },
    );
    const project = await jsonApi("editorial_a", "/api/projects", {
      title: "Synthetic coastal study",
      subtitle: "Neutral moving colour study",
    });
    const foreign = await jsonApi("editorial_b", "/api/projects", {
      title: "Separate tenant study",
    });
    const form = new FormData();
    form.set(
      "file",
      new Blob([await readFile(source)], { type: "video/mp4" }),
      "neutral-source.mp4",
    );
    assert.equal(
      (
        await api("editorial_a", `/api/projects/${project.id}/upload`, {
          method: "POST",
          body: form,
        })
      ).status,
      200,
    );
    await jsonApi(
      "editorial_a",
      `/api/projects/${project.id}/brief`,
      { teaser_seconds: 6, pilot_seconds: 8 },
      "PUT",
    );
    await jsonApi("editorial_a", `/api/projects/${project.id}/run`, {
      multicam: false,
      burn_captions: false,
    });
    async function waitDone(id = project.id) {
      for (let attempt = 0; attempt < 300; attempt++) {
        const response = await api("editorial_a", `/api/projects/${id}`);
        assert.equal(response.status, 200);
        const detail = await response.json();
        if (detail.job.state === "failed")
          throw new Error(`Real offline render failed: ${detail.job.detail}`);
        if (detail.job.state === "done") return detail;
        await delay(500);
      }
      throw new Error("Real offline render did not complete in time.");
    }
    const initial = await waitDone();
    assert.equal(initial.job.approval, null);
    assert.equal(initial.job.review_state, "ready_for_review");
    const service = async (request) => {
      const url = new URL(request.url);
      assert.equal(url.origin, "https://opli.internal");
      const principal = request.headers.get("x-tngo-principal");
      const tenant =
        principal === OWNER_PRINCIPAL
          ? "editorial_a"
          : principal === "org_tngo:other-owner"
            ? "editorial_b"
            : null;
      if (!tenant) return new Response(null, { status: 403 });
      if (url.pathname === "/scope") return Response.json({ tenantId: tenant, mode: "offline" });
      if (request.headers.get("x-opli-tenant") !== tenant)
        return new Response(null, { status: 403 });
      assert.match(url.pathname, /^\/api\/(?:v1\/)?projects(?:\/|$)/);
      const headers = {};
      for (const name of ["content-type", "range"])
        if (request.headers.has(name)) headers[name] = request.headers.get(name);
      return api(tenant, url.pathname + url.search, {
        method: request.method,
        headers,
        ...(request.method === "GET" ? {} : { body: await request.arrayBuffer() }),
      });
    };
    return {
      project: project.id,
      foreign: foreign.id,
      initial,
      service,
      waitDone,
      calls,
      close,
      api,
      data,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
