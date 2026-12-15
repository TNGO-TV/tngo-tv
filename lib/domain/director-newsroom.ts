import { artifactKinds, type DirectorJob } from "./director";

export async function directorDraftInput(job: DirectorJob) {
  if (
    job.state !== "review" ||
    !job.safeToClose ||
    !job.sources.length ||
    artifactKinds.some((kind) => !job.artifacts.some((artifact) => artifact.kind === kind)) ||
    job.artifacts.some((artifact) => artifact.status !== "approved")
  )
    throw new Error("Review every current artifact before creating the newsroom draft.");
  const proof = JSON.stringify({
    id: job.id,
    revision: job.revision,
    artifacts: job.artifacts.map(({ artifactId, renderVersion, sha256 }) => ({
      artifactId,
      renderVersion,
      sha256,
    })),
  });
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(proof))),
    (byte) => byte.toString(16).padStart(2, "0"),
  )
    .join("")
    .slice(0, 20);
  const slug = `director-${
    job.id
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "job"
  }-r${job.revision}-${hash}`;
  return {
    slug,
    headline: job.title.slice(0, 200),
    blurb: job.brief.story.slice(0, 600),
    series: "monday-muse",
    section: "feature",
    brandSlug: "",
    tags: "",
    imageAlt: "",
    imageCredit: "",
    body: [
      { type: "p", text: job.brief.story },
      { type: "h2", text: "Editorial review notes" },
      ...job.artifacts.map((artifact) => ({
        type: "p",
        text: `${artifact.title}: ${artifact.rationale}\nRender ${artifact.renderVersion}; SHA-256 ${artifact.sha256}.`,
      })),
      { type: "h2", text: "Private source material" },
      ...job.sources.map((source) => ({
        type: "p",
        text: source.filename,
        sourceHref: `https://tngo.tv/studio?director=${job.id}&source=${source.id}`,
      })),
    ],
  };
}
