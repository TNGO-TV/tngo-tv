import {
  parseArtifactCatalog,
  type ArtifactCatalog,
  type ArtifactDecision,
} from "./director-artifacts";
/** Pinned to tervory-opli fa805e71b42509c3ef4e44e6db4636a8438330b5, studio/docs/director-api.md. */
/** Deployment defaults; authenticated access separately advertises the optional offline binding. */
export const OPLI_CAPABILITIES = Object.freeze({
  resumablePrivateR2: false,
  preApprovalMux: false,
  perArtifactApproval: false,
  serverTransportConnected: false,
});
export type OpliJobState = "idle" | "queued" | "working" | "done" | "failed" | "migration_required";
export type OpliProject = {
  project: { id: string; title: string };
  job: {
    state: OpliJobState;
    review_state: "ready_for_review" | "unavailable";
    publication_state: "unapproved" | "approved";
    review_artifacts: Record<string, string>;
    id: string | null;
    detail: string | null;
    version: string | null;
    attempts: number | null;
    approval: null | { version: string; files: Record<string, string> };
  };
  originals: Array<{ id: string; name: string; sha256: string }>;
  cuts: Array<{
    stem: string;
    revision: string;
    files: Record<string, string>;
    items: Array<{ id: string; type: string; caption: string; text: string; reason: string }>;
  }>;
};
export type OpliCorrection = { revision: string; item: string; author: string; reason: string } & (
  | { op: "trim"; in: number; out: number }
  | { op: "drop" }
  | { op: "move"; to: number }
  | { op: "caption"; text: string }
);
function normalizeOpliState(raw: unknown): OpliJobState | null {
  if (raw === "migration-required" || raw === "migration_required") return "migration_required";
  if (typeof raw === "string" && ["idle", "queued", "working", "done", "failed"].includes(raw))
    return raw as OpliJobState;
  return null;
}
export function parseOpliProject(value: unknown): OpliProject {
  const project = value as OpliProject;
  const state = normalizeOpliState(project?.job?.state);
  if (
    !project ||
    typeof project.project?.id !== "string" ||
    !/^[a-zA-Z0-9_-]+$/.test(project.project.id) ||
    typeof project.project.title !== "string" ||
    !state ||
    !Array.isArray(project.cuts)
  )
    throw new Error("Invalid Studio project response.");
  if (
    project.job.version !== null &&
    (typeof project.job.version !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(project.job.version))
  )
    throw new Error("Invalid render version.");
  if (state === "done" && !project.job.version)
    throw new Error("Completed render version is missing.");
  if (
    project.job.approval &&
    (state !== "done" || project.job.approval.version !== project.job.version)
  )
    throw new Error("Approval does not match the current completed version.");
  if (
    !["ready_for_review", "unavailable"].includes(project.job.review_state) ||
    !["unapproved", "approved"].includes(project.job.publication_state) ||
    (project.job.review_state === "ready_for_review" &&
      (state !== "done" || !project.job.version)) ||
    (project.job.publication_state === "approved") !== Boolean(project.job.approval) ||
    (state === "migration_required" &&
      (project.job.review_state !== "unavailable" ||
        project.job.publication_state !== "unapproved" ||
        Boolean(project.job.approval)))
  )
    throw new Error("Invalid review or publication state.");
  for (const cut of project.cuts) {
    if (
      !/^[a-zA-Z0-9_-]+$/.test(cut.stem) ||
      typeof cut.revision !== "string" ||
      !cut.files ||
      typeof cut.files !== "object"
    )
      throw new Error("Invalid cut response.");
    for (const href of Object.values(cut.files)) {
      const prefix = `/api/projects/${project.project.id}/versions/${project.job.version}/files/`;
      if (
        typeof href !== "string" ||
        !href.startsWith(prefix) ||
        !/^[a-zA-Z0-9_.-]+$/.test(href.slice(prefix.length))
      )
        throw new Error("Invalid private artifact link.");
    }
  }
  if (
    project.job.approval &&
    (!project.job.approval.files ||
      typeof project.job.approval.files !== "object" ||
      Object.entries(project.job.approval.files).some(
        ([name, hash]) => !/^[A-Za-z0-9_.-]+$/.test(name) || !/^[a-f0-9]{64}$/.test(hash),
      ))
  )
    throw new Error("Invalid approval manifest.");
  const review = project.job.review_artifacts ?? {};
  if (
    !review ||
    typeof review !== "object" ||
    Array.isArray(review) ||
    Object.entries(review).some(
      ([name, hash]) => !/^[A-Za-z0-9_-]+\.mp4$/.test(name) || !/^[a-f0-9]{64}$/.test(hash),
    ) ||
    (Object.keys(review).length > 0 &&
      (state !== "done" || project.job.review_state !== "ready_for_review"))
  )
    throw new Error("Invalid current review artifacts.");
  const text = (value: unknown) => (typeof value === "string" ? value.slice(0, 2000) : "");
  return {
    project: { id: project.project.id, title: project.project.title },
    job: {
      state,
      review_state: project.job.review_state,
      publication_state: project.job.publication_state,
      review_artifacts: { ...review },
      id: project.job.id,
      detail: null,
      version: project.job.version,
      attempts: project.job.attempts,
      approval: project.job.approval
        ? { version: project.job.approval.version, files: project.job.approval.files }
        : null,
    },
    originals: Array.isArray(project.originals)
      ? project.originals.map((source) => ({
          id: text(source.id),
          name: text(source.name),
          sha256: text(source.sha256),
        }))
      : [],
    cuts: project.cuts.map((cut) => ({
      stem: cut.stem,
      revision: cut.revision,
      files: cut.files,
      items: Array.isArray(cut.items)
        ? cut.items.map((item) => ({
            id: text(item.id),
            type: text(item.type),
            caption: text(item.caption),
            text: text(item.text),
            reason: text(item.reason),
          }))
        : [],
    })),
  };
}
export function createOpliDirectorClient(fetcher: typeof fetch = fetch) {
  const endpoint = "/api/studio/director/opli";
  async function request(path: string, body?: unknown) {
    const response = await fetcher(endpoint + path, {
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      ...(body !== undefined
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
    if (!response.ok)
      throw new Error(
        response.status === 409
          ? "Refresh and review the current completed version."
          : "The Studio worker connection is unavailable.",
      );
    const value: unknown = await response.json();
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("Invalid Studio response.");
    return value as Record<string, unknown>;
  }
  async function project(id: string) {
    return parseOpliProject(await request(`/projects/${encodeURIComponent(id)}`));
  }
  function completed(current: OpliProject) {
    if (current.job.state === "migration_required")
      throw new Error("This legacy project requires operator migration before review or changes.");
    if (current.job.state !== "done" || !current.job.version)
      throw new Error("Review the current completed render before approval or corrections.");
    return current.job.version;
  }
  return {
    project,
    async artifactReviews(current: OpliProject) {
      const version = completed(current);
      return parseArtifactCatalog(
        await request(`/projects/${current.project.id}/artifact-reviews`),
        current.project.id,
        version,
      );
    },
    async decideArtifact(current: ArtifactCatalog, artifact: string, decision: ArtifactDecision) {
      const selected = current.artifacts.find((row) => row.artifact === artifact);
      if (!current.can_decide || !selected) throw new Error("Artifact decisions are unavailable.");
      const requestId = crypto.randomUUID();
      let failure: unknown;
      try {
        await request(`/projects/${current.project_id}/artifact-reviews/decisions`, {
          version: current.version,
          manifest_sha256: current.manifest_sha256,
          artifact,
          sha256: selected.sha256,
          decision,
          request_id: requestId,
          expected_decision_id: selected.decision?.id ?? null,
        });
      } catch (error) {
        failure = error;
      }
      // Never replay a write after a lost response. GET reconciles its request ID.
      const refreshed = parseArtifactCatalog(
        await request(`/projects/${current.project_id}/artifact-reviews`),
        current.project_id,
        current.version,
      );
      if (
        refreshed.artifacts.find((row) => row.artifact === artifact)?.decision?.request_id !==
        requestId
      )
        throw failure ?? new Error("The decision changed. Refresh before deciding again.");
      return refreshed;
    },
    async projects(): Promise<Array<{ id: string; title: string }>> {
      const value = await request("/projects");
      if (
        !Array.isArray(value.projects) ||
        value.projects.some(
          (p: { id: string; title: string }) =>
            !/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(p.id) || typeof p.title !== "string",
        )
      )
        throw new Error("Invalid Studio projects.");
      return value.projects as Array<{ id: string; title: string }>;
    },
    async review(current: OpliProject, artifact: string) {
      const version = completed(current),
        sha256 = current.job.review_artifacts[artifact];
      if (current.job.review_state !== "ready_for_review" || !sha256)
        throw new Error("Refresh the current review artifacts.");
      const grant = await request(`/projects/${current.project.id}/review`, {
        version,
        artifact,
        sha256,
        ttl_seconds: 120,
      });
      if (
        grant.purpose !== "review" ||
        grant.mode !== "offline" ||
        grant.project_id !== current.project.id ||
        grant.version !== version ||
        grant.artifact !== artifact ||
        grant.sha256 !== sha256 ||
        !Number.isInteger(grant.expires_at) ||
        Number(grant.expires_at) * 1000 <= Date.now() ||
        typeof grant.url !== "string" ||
        !/^\/api\/studio\/director\/opli\/media\/[A-Za-z0-9_.-]{16,2048}$/.test(grant.url)
      )
        throw new Error("Invalid private review receipt.");
      return grant as {
        purpose: "review";
        mode: "offline";
        version: string;
        artifact: string;
        sha256: string;
        expires_at: number;
        url: string;
      };
    },
    async approve(current: OpliProject) {
      await request(`/projects/${current.project.id}/approve`, { version: completed(current) });
      return project(current.project.id); // approval is authoritative only on refreshed project.job.approval.
    },
    async correct(current: OpliProject, stem: string, corrections: OpliCorrection[]) {
      const version = completed(current);
      const cut = current.cuts.find((item) => item.stem === stem);
      if (
        !cut ||
        !corrections.length ||
        corrections.some(
          (item) => item.revision !== cut.revision || !item.author.trim() || !item.reason.trim(),
        )
      )
        throw new Error("Corrections must name the displayed EDL revision, author and reason.");
      await request(`/projects/${current.project.id}/correct`, { version, stem, corrections });
      return project(current.project.id);
    },
    async retry(current: OpliProject) {
      if (current.job.state === "migration_required")
        throw new Error("Migration-required projects are read-only and cannot be retried.");
      if (current.job.state !== "failed") throw new Error("Only failed jobs can be retried.");
      await request(`/projects/${current.project.id}/retry`, {});
      return project(current.project.id);
    },
  };
}
