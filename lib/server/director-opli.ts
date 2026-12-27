import { ARTIFACT_DECISIONS, parseArtifactCatalog } from "../client/director-artifacts";
import { logError } from "./log";
import { parseOpliProject } from "../client/director-opli";

/** Server-only offline service binding. No browser credential or upstream URL is accepted. */
export type DirectorService = Pick<Fetcher, "fetch">;
export type DirectorOpliOptions = {
  /** Persistent signing/encryption secret shared across worker isolates. */
  secret?: string;
  /** Optional previous secret accepted during zero-downtime key rotation. */
  previousSecret?: string;
  /** Maximum JSON payload size accepted from upstream (bytes). */
  maxJsonBytes?: number;
  /** Maximum media stream size forwarded per request (bytes). */
  maxStreamBytes?: number;
  /** Optional clock source (milliseconds) for deterministic tests. */
  now?: () => number;
};

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const MP4 = /^[A-Za-z0-9_-]{1,188}\.mp4$/;
const HASH = /^[a-f0-9]{64}$/;
const HANDLE = /^\/media\/([a-f0-9]{8}\.[A-Za-z0-9_-]{32,2048})$/;
const DEFAULT_MAX_JSON_BYTES = 2_000_000;
const DEFAULT_MAX_STREAM_BYTES = 64 * 1024 * 1024;
const GRANT_AAD = new TextEncoder().encode("tngo.director.opli.grant.v1");
const privateHeaders = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };

type Grant = {
  principal: string;
  tenant: string;
  project: string;
  version: string;
  artifact: string;
  sha256: string;
  expires: number;
  upstream: string;
};

// Ephemeral fallback used ONLY when direct unit callers omit options entirely.
// Production route handlers always pass an explicit options object with the configured Worker secret.
let implicitFallbackSecret: string | null = null;

function resolveGrantSecrets(options?: DirectorOpliOptions): {
  current: string;
  previous?: string;
} {
  if (options === undefined) {
    if (!implicitFallbackSecret) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      implicitFallbackSecret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    return { current: implicitFallbackSecret };
  }
  const current = typeof options.secret === "string" ? options.secret.trim() : "";
  if (current.length < 16) fail(503);
  const previous =
    typeof options.previousSecret === "string" && options.previousSecret.trim().length >= 16
      ? options.previousSecret.trim()
      : undefined;
  return { current, previous };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveGrantKey(secret: string): Promise<{ kid: string; key: CryptoKey }> {
  const encoder = new TextEncoder();
  const [kidDigest, keyDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(`tngo-director-grant-kid:${secret}`)),
    crypto.subtle.digest("SHA-256", encoder.encode(`tngo-director-grant-key:${secret}`)),
  ]);
  const kid = Array.from(new Uint8Array(kidDigest).slice(0, 4), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const key = await crypto.subtle.importKey("raw", keyDigest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
  return { kid, key };
}

async function sealGrant(grant: Grant, secret: string): Promise<string> {
  const { kid, key } = await deriveGrantKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(grant));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: GRANT_AAD }, key, plaintext),
  );
  const packed = new Uint8Array(iv.length + ciphertext.length);
  packed.set(iv, 0);
  packed.set(ciphertext, iv.length);
  const handle = `${kid}.${toBase64Url(packed)}`;
  if (handle.length > 2048) fail(503);
  return handle;
}

async function openGrant(handle: string, secrets: string[]): Promise<Grant | null> {
  const dot = handle.indexOf(".");
  if (dot !== 8) return null;
  const kid = handle.slice(0, 8);
  let packed: Uint8Array;
  try {
    packed = fromBase64Url(handle.slice(9));
  } catch {
    return null;
  }
  if (packed.length < 28) return null;
  const iv = packed.slice(0, 12);
  const ciphertext = packed.slice(12);
  for (const secret of secrets) {
    const derived = await deriveGrantKey(secret);
    if (derived.kid !== kid) continue;
    try {
      const plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: GRANT_AAD },
        derived.key,
        ciphertext,
      );
      const parsed = JSON.parse(new TextDecoder().decode(plaintext)) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      const g = parsed as Record<string, unknown>;
      if (
        typeof g.principal !== "string" ||
        typeof g.tenant !== "string" ||
        !validId(g.project) ||
        !validId(g.version) ||
        typeof g.artifact !== "string" ||
        !MP4.test(g.artifact) ||
        typeof g.sha256 !== "string" ||
        !HASH.test(g.sha256) ||
        !Number.isInteger(g.expires) ||
        typeof g.upstream !== "string" ||
        !g.upstream.startsWith(
          `/api/projects/${g.project}/review/${g.version}/files/${g.artifact}?token=`,
        )
      ) {
        return null;
      }
      return g as unknown as Grant;
    } catch {
      return null;
    }
  }
  return null;
}

class BoundaryError extends Error {
  constructor(
    public status: number,
    public clientMessage?: string,
  ) {
    super(clientMessage ?? "Private Director request unavailable.");
  }
}
function fail(status: number, clientMessage?: string): never {
  throw new BoundaryError(status, clientMessage);
}
function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers: privateHeaders });
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(422);
  return value as Record<string, unknown>;
}
function only(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).some((key) => !keys.includes(key))) fail(422);
}
async function json(response: Response, maxBytes: number) {
  const declared = response.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    await response.body?.cancel();
    fail(503);
  }
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) fail(503);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return fail(503);
    }
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      fail(503);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    return fail(503);
  }
}
function boundedStream(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let total = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        controller.error(new BoundaryError(503));
        return;
      }
      controller.enqueue(value);
    },
    async cancel(reason) {
      await reader.cancel(reason);
    },
  });
}
async function input(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) fail(415);
  const reader = request.body?.getReader();
  if (!reader) fail(422);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16384) {
      await reader.cancel();
      fail(413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return record(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return fail(422);
  }
}
function validId(value: unknown): value is string {
  return typeof value === "string" && ID.test(value);
}

export async function directorOpliRequest(
  request: Request,
  service: DirectorService,
  principal: string,
  options?: DirectorOpliOptions,
) {
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/studio\/director\/opli/, "");
    if (url.search || !principal || principal.length > 256) fail(404);
    const maxJsonBytes = options?.maxJsonBytes ?? DEFAULT_MAX_JSON_BYTES;
    const maxStreamBytes = options?.maxStreamBytes ?? DEFAULT_MAX_STREAM_BYTES;
    const nowMs = options?.now ? options.now() : Date.now();
    const upstream = async (path: string, options: RequestInit = {}) => {
      try {
        return await service.fetch(
          new Request(`https://opli.internal${path}`, {
            ...options,
            redirect: "manual",
            headers: { ...options.headers, "x-tngo-principal": principal },
          }),
        );
      } catch {
        return fail(503);
      }
    };
    const scoped = await upstream("/scope");
    if (!scoped.ok) fail(scoped.status === 403 ? 403 : 503);
    const scope = record(await json(scoped, maxJsonBytes));
    if (!validId(scope.tenantId) || scope.mode !== "offline") fail(503);
    const tenant = scope.tenantId;
    const call = async (path: string, options: RequestInit = {}) => {
      const response = await upstream(path, {
        ...options,
        headers: { ...options.headers, "x-opli-tenant": tenant },
      });
      if (![200, 206, 416].includes(response.status)) {
        await response.body?.cancel();
        fail([401, 403, 404, 409, 422, 503].includes(response.status) ? response.status : 503);
      }
      return response;
    };
    const loadProject = async (project: string) => {
      const raw = record(await json(await call(`/api/projects/${project}`), maxJsonBytes));
      if (record(raw.project).tenant_id !== tenant) fail(503);
      try {
        const parsed = parseOpliProject(raw);
        if (parsed.project.id !== project) fail(503);
        return parsed;
      } catch {
        return fail(503);
      }
    };
    const media = HANDLE.exec(path);
    if (media && ["GET", "HEAD"].includes(request.method)) {
      const secrets = resolveGrantSecrets(options);
      const grant = await openGrant(
        media[1],
        secrets.previous ? [secrets.current, secrets.previous] : [secrets.current],
      );
      if (!grant || grant.principal !== principal || grant.tenant !== tenant) fail(404);
      if (nowMs >= grant.expires * 1000) fail(403);
      const range = request.headers.get("range");
      if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) fail(416);
      // Recheck current project version, review state, and artifact SHA-256 on every media read.
      const current = await loadProject(grant.project);
      if (
        current.job.state !== "done" ||
        current.job.review_state !== "ready_for_review" ||
        current.job.version !== grant.version ||
        current.job.review_artifacts[grant.artifact] !== grant.sha256
      ) {
        fail(409);
      }
      const response = await call(grant.upstream, { headers: range ? { range } : {} });
      const headers = new Headers(privateHeaders);
      headers.set("x-content-type-options", "nosniff");
      for (const name of ["content-length", "content-range", "accept-ranges"]) {
        const value = response.headers.get(name);
        if (value) headers.set(name, value);
      }
      if (
        response.status !== 416 &&
        response.headers.get("content-type")?.split(";")[0] !== "video/mp4"
      ) {
        await response.body?.cancel();
        fail(503);
      }
      if (response.status === 416) {
        await response.body?.cancel();
        headers.delete("content-length");
        return new Response(null, { status: 416, headers });
      }
      const contentLength = response.headers.get("content-length");
      if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > maxStreamBytes) {
        await response.body?.cancel();
        fail(503);
      }
      headers.set("content-type", "video/mp4");
      if (request.method === "HEAD") {
        await response.body?.cancel();
        return new Response(null, { status: response.status, headers });
      }
      return new Response(response.body ? boundedStream(response.body, maxStreamBytes) : null, {
        status: response.status,
        headers,
      });
    }
    if (path === "/projects" && request.method === "GET") {
      const data = record(await json(await call("/api/projects"), maxJsonBytes));
      if (!Array.isArray(data.projects)) fail(503);
      return reply({
        projects: data.projects.map((item) => {
          const p = record(item);
          if (!validId(p.id) || p.tenant_id !== tenant || typeof p.title !== "string") fail(503);
          return { id: p.id, title: p.title };
        }),
      });
    }
    const reviews =
      /^\/projects\/([A-Za-z0-9][A-Za-z0-9_-]{0,95})\/artifact-reviews(\/decisions)?$/.exec(path);
    if (reviews) {
      const [, project, decisionAction] = reviews;
      if (request.method !== (decisionAction ? "POST" : "GET")) fail(405);
      const endpoint = `/api/v1/projects/${project}/artifact-reviews`;
      const raw = record(await json(await call(endpoint), maxJsonBytes));
      if (raw.tenant_id !== tenant || raw.project_id !== project || !validId(raw.version))
        fail(503);
      if (!Array.isArray(raw.artifacts)) fail(503);
      for (const item of raw.artifacts) {
        const event = record(item).decision;
        if (
          event !== null &&
          (record(event).tenant_id !== tenant || record(event).project_id !== project)
        )
          fail(503);
      }
      const catalog = parseArtifactCatalog(raw, project, raw.version);
      if (!decisionAction) return reply(catalog);
      if (!catalog.can_decide) fail(403);
      const body = await input(request);
      only(body, [
        "version",
        "manifest_sha256",
        "artifact",
        "sha256",
        "decision",
        "request_id",
        "expected_decision_id",
      ]);
      if (
        !validId(body.request_id) ||
        !validId(body.version) ||
        typeof body.manifest_sha256 !== "string" ||
        !HASH.test(body.manifest_sha256) ||
        typeof body.sha256 !== "string" ||
        !HASH.test(body.sha256) ||
        typeof body.artifact !== "string" ||
        !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,191}$/.test(body.artifact) ||
        !Object.values(ARTIFACT_DECISIONS).some((decision) => decision === body.decision) ||
        !(
          body.expected_decision_id === null ||
          (typeof body.expected_decision_id === "string" &&
            /^[a-f0-9]{32}$/.test(body.expected_decision_id))
        )
      )
        fail(422);
      if (body.version !== catalog.version || body.manifest_sha256 !== catalog.manifest_sha256)
        fail(409);
      const selected = catalog.artifacts.find((item) => item.artifact === body.artifact);
      if (!selected) fail(404);
      if (
        selected.sha256 !== body.sha256 ||
        (selected.decision?.id ?? null) !== body.expected_decision_id
      )
        fail(409);
      // The real engine atomically rechecks tenant, manifest, request ID and previous decision.
      // Do not return its actor metadata; browser success requires a fresh catalog GET.
      await (
        await call(`${endpoint}/decisions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        })
      ).body?.cancel();
      return reply({ accepted: true });
    }
    const match =
      /^\/projects\/([A-Za-z0-9][A-Za-z0-9_-]{0,95})(?:\/(review|approve|correct|retry))?$/.exec(
        path,
      );
    if (!match) fail(404);
    const [, project, action] = match;
    if (!action && request.method === "GET") return reply(await loadProject(project));
    if (!action || request.method !== "POST") fail(405);
    const body = await input(request);
    const current = await loadProject(project);
    if (current.job.state === "migration_required") {
      fail(
        409,
        "This legacy project requires operator migration in Studio before changes or retry can continue.",
      );
    }
    if (action === "retry") {
      only(body, []);
      if (current.job.state !== "failed") fail(409);
    } else {
      if (
        current.job.state !== "done" ||
        current.job.review_state !== "ready_for_review" ||
        body.version !== current.job.version
      )
        fail(409);
    }
    if (action === "review") {
      only(body, ["version", "artifact", "sha256", "ttl_seconds"]);
      const ttl = body.ttl_seconds ?? 120;
      if (
        typeof body.artifact !== "string" ||
        !MP4.test(body.artifact) ||
        typeof body.sha256 !== "string" ||
        !HASH.test(body.sha256) ||
        !Number.isInteger(ttl) ||
        Number(ttl) < 1 ||
        Number(ttl) > 300
      )
        fail(422);
      if (current.job.review_artifacts[body.artifact] !== body.sha256) fail(409);
      const secrets = resolveGrantSecrets(options);
      const raw = record(
        await json(
          await call(`/api/projects/${project}/review`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...body, ttl_seconds: ttl }),
          }),
          maxJsonBytes,
        ),
      );
      const prefix = `/api/projects/${project}/review/${body.version}/files/${body.artifact}`;
      if (typeof raw.url !== "string" || !raw.url.startsWith(prefix + "?token=")) fail(503);
      const target = new URL(raw.url, "https://opli.internal");
      const token = target.searchParams.get("token");
      const now = Math.floor(nowMs / 1000);
      if (
        target.origin !== "https://opli.internal" ||
        target.pathname !== prefix ||
        target.hash ||
        [...target.searchParams.keys()].join() !== "token" ||
        !token ||
        !/^[A-Za-z0-9_.-]{1,8192}$/.test(token) ||
        raw.purpose !== "review" ||
        raw.mode !== "offline" ||
        raw.review_state !== "ready_for_review" ||
        raw.tenant_id !== tenant ||
        raw.project_id !== project ||
        raw.version !== body.version ||
        raw.artifact !== body.artifact ||
        raw.sha256 !== body.sha256 ||
        !Number.isInteger(raw.expires_at) ||
        Number(raw.expires_at) <= now ||
        Number(raw.expires_at) > now + Number(ttl) + 2
      )
        fail(503);
      const handle = await sealGrant(
        {
          principal,
          tenant,
          project,
          version: String(body.version),
          artifact: body.artifact,
          sha256: body.sha256,
          expires: Number(raw.expires_at),
          upstream: raw.url,
        },
        secrets.current,
      );
      return reply({
        purpose: "review",
        mode: "offline",
        project_id: project,
        version: body.version,
        artifact: body.artifact,
        sha256: body.sha256,
        expires_at: raw.expires_at,
        url: `/api/studio/director/opli/media/${handle}`,
      });
    }
    if (action === "approve") only(body, ["version"]);
    if (action === "correct") {
      only(body, ["version", "stem", "corrections"]);
      const cut = current.cuts.find((item) => item.stem === body.stem);
      if (!cut || !Array.isArray(body.corrections) || body.corrections.length !== 1) fail(422);
      const correction = record(body.corrections[0]);
      only(correction, ["revision", "item", "author", "reason", "op", "text"]);
      if (
        correction.op !== "caption" ||
        correction.revision !== cut.revision ||
        !cut.items.some((item) => item.id === correction.item && item.type === "clip") ||
        typeof correction.text !== "string" ||
        !correction.text.trim() ||
        correction.text.length > 500 ||
        typeof correction.reason !== "string" ||
        !correction.reason.trim() ||
        correction.reason.length > 1000
      )
        fail(422);
      body.corrections = [{ ...correction, author: principal }];
    }
    await (
      await call(`/api/projects/${project}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      })
    ).body?.cancel();
    return reply({ accepted: true }); // Browser must GET authoritative state; no optimistic approval.
  } catch (error) {
    const status = error instanceof BoundaryError ? error.status : 503;
    const message =
      error instanceof BoundaryError && error.clientMessage
        ? error.clientMessage
        : status === 409
          ? "Refresh and review the current completed version."
          : "Private Director request unavailable.";
    logError("studio.director.opli", error, { request, status });
    return reply({ message }, status);
  }
}
