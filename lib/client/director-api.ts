import { directorDraftInput } from "../domain/director-newsroom";
import {
  binding,
  DIRECTOR_CONTRACT,
  parsePlayback,
  parseSnapshot,
  type DirectorCommand,
  type DirectorJob,
  type DirectorSnapshot,
  type Artifact,
} from "../domain/director";
import { fileResumeFingerprint } from "./media-upload-pipeline";

const endpoint = "/api/studio/director";
export class DirectorApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export function createDirectorClient(fetcher: typeof fetch = fetch) {
  async function request(path: string, init: RequestInit = {}) {
    const response = await fetcher(`${endpoint}${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: { "x-director-contract": DIRECTOR_CONTRACT, ...init.headers },
    });
    if (!response.ok) {
      // Do not reflect an upstream body containing signed credentials into the UI.
      const message =
        response.status === 409
          ? "This render changed. Refresh and review the current version."
          : response.status === 403 || response.status === 401
            ? "Director access is required."
            : response.status === 404
              ? "Director is not enabled."
              : "Director is unavailable. Refresh to confirm the saved state before retrying.";
      throw new DirectorApiError(message, response.status);
    }
    return response.json() as Promise<unknown>;
  }
  const snapshot = async () => parseSnapshot(await request(""));
  const command = async (command: DirectorCommand, key = crypto.randomUUID()) =>
    parseSnapshot(
      await request("", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify(command),
      }),
    );
  return {
    snapshot,
    command,
    async newsroomDraft(job: DirectorJob): Promise<NonNullable<DirectorJob["newsroomDraft"]>> {
      const input = await directorDraftInput(job);
      const form = new FormData();
      form.set("article", JSON.stringify(input));
      const options = {
        credentials: "same-origin" as const,
        cache: "no-store" as const,
        redirect: "error" as const,
      };
      let response = await fetcher("/api/studio/news", { ...options, method: "POST", body: form });
      // A deterministic slug makes an uncertain response recoverable without overwriting an editor's work.
      if (response.status === 409)
        response = await fetcher(
          `/api/studio/news?slug=${encodeURIComponent(input.slug)}`,
          options,
        );
      if (!response.ok)
        throw new DirectorApiError(
          "The newsroom draft could not be confirmed. Refresh the news desk before retrying.",
          response.status,
        );
      const article = (await response.json()) as {
        slug?: string;
        source?: string;
        state?: string;
        bodyJson?: string;
      };
      const expectedBody = input.body.map((block) => ({
        type: block.type,
        spans: [
          { t: block.text.trim(), ...("sourceHref" in block ? { href: block.sourceHref } : {}) },
        ],
      }));
      if (
        article.slug !== input.slug ||
        article.source !== "studio" ||
        article.state !== "Draft" ||
        typeof article.bodyJson !== "string" ||
        JSON.stringify(JSON.parse(article.bodyJson)) !== JSON.stringify(expectedBody)
      )
        throw new Error(
          "The newsroom receipt does not match this draft. Open the news desk to review it.",
        );
      return {
        id: input.slug,
        status: "draft",
        href: `/studio/news?draft=${input.slug}`,
        sources: job.sources.map((source) => ({
          id: source.id,
          href: `/studio?director=${job.id}&source=${source.id}`,
        })),
      };
    },
    async prepare(files: File[]) {
      if (!files.length || files.length > 20 || files.some((file) => !file.size))
        throw new Error("Choose between 1 and 20 nonempty source files.");
      return Promise.all(
        files.map(async (file) => ({
          filename: file.name,
          bytes: file.size,
          fingerprint: await fileResumeFingerprint(file),
        })),
      );
    },
    async resume(
      job: DirectorJob,
      files: File[],
      signal: AbortSignal,
      progress: (value: number) => void,
    ): Promise<DirectorSnapshot> {
      let current = job;
      for (const file of files) {
        signal.throwIfAborted();
        const fingerprint = await fileResumeFingerprint(file, signal);
        let source = current.sources.find(
          (source) =>
            source.filename === file.name &&
            source.bytes === file.size &&
            source.fingerprint === fingerprint,
        );
        if (!source)
          throw new Error(
            "Select the same original file to resume. Its contents must match the saved source.",
          );
        while (!source.durable && source.offset < source.bytes) {
          signal.throwIfAborted();
          const offset = source.offset;
          const next = Math.min(file.size, offset + 4 * 1024 * 1024);
          const updated = parseSnapshot(
            await request(
              `/jobs/${encodeURIComponent(job.id)}/sources/${encodeURIComponent(source.id)}`,
              {
                method: "PUT",
                signal,
                headers: {
                  "content-type": "application/octet-stream",
                  "upload-offset": String(offset),
                  "x-source-fingerprint": fingerprint,
                },
                body: file.slice(offset, next),
              },
            ),
          );
          current = updated.jobs.find((item) => item.id === job.id)!;
          const receipt = current?.sources.find((item) => item.id === source!.id);
          if (!receipt || receipt.offset !== next || receipt.fingerprint !== fingerprint)
            throw new Error("The upload receipt did not match. Refresh before resuming.");
          source = receipt;
          progress(
            Math.round(
              (current.sources.reduce((sum, item) => sum + item.offset, 0) /
                current.sources.reduce((sum, item) => sum + item.bytes, 0)) *
                100,
            ),
          );
        }
      }
      // The worker must verify every original and persist the queued job before returning safeToClose.
      return command({ action: "close_upload", jobId: job.id, expectedRevision: current.revision });
    },
    async playback(job: DirectorJob, artifact: Artifact) {
      const result = await request(`/jobs/${encodeURIComponent(job.id)}/playback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(binding(artifact)),
      });
      // Normalize same-origin paths for portable contract validation, never accept an external origin.
      const value = result as Record<string, unknown>;
      if (typeof value?.url !== "string" || !value.url.startsWith("/api/studio/director/media/"))
        throw new Error("Private playback address is invalid.");
      const grant = parsePlayback(
        { ...value, url: new URL(value.url, "https://director.invalid").href },
        binding(artifact),
      );
      const expectedType =
        artifact.kind === "vtt"
          ? "text/vtt"
          : artifact.kind === "thumbnail"
            ? "image/png"
            : "video/mp4";
      if (grant.contentType !== expectedType)
        throw new Error("Private preview format does not match this artifact.");
      return { ...grant, url: value.url };
    },
  };
}
export type DirectorClient = ReturnType<typeof createDirectorClient>;
