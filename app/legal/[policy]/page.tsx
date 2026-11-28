import { notFound } from "next/navigation";
import { PolicyDocument } from "../policy-document";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/legal--_policy.json";
import { policyBindings } from "./policy-exact-bindings";
import { resolvePolicyRevision, type PolicySelectors } from "../policy-registry";

type Props = { params: Promise<{ policy: string }>; searchParams: Promise<PolicySelectors> };
export async function generateMetadata({ params, searchParams }: Props) {
  const { policy } = await params;
  const document = resolvePolicyRevision(policy, await searchParams);
  return { title: document ? `${document.title} | TNGO TV` : "Policy not found | TNGO TV" };
}

export default async function PolicyPage({ params, searchParams }: Props) {
  const { policy } = await params;
  const document = resolvePolicyRevision(policy, await searchParams);
  if (!document) notFound();
  // The document's own heading and "Version … | Effective date: …" line fill the frame's title
  // and version layers; the rest is the policy text.
  const blocks = document.markdown.trim().split(/\n\s*\n/);
  const heading = blocks[0]?.startsWith("# ") ? blocks.shift()!.slice(2) : document.title;
  const versionLine = blocks[0]?.startsWith("Version ")
    ? blocks.shift()!
    : `Version ${document.version}`;
  const version =
    (document.status === "candidate" ? "Review copy, not yet effective. " : "") +
    versionLine.replace(" | ", " · ");
  const frames = layouts as unknown as RouteLayouts;
  return (
    <div
      data-policy-version={document.version}
      data-policy-status={document.status}
      data-policy-sha256={document.sha256}
    >
      <FigmaLayoutView
        layouts={frames}
        bindings={policyBindings(frames, {
          title: heading,
          version,
          document: (
            <div className="figmaProse">
              <PolicyDocument markdown={blocks.join("\n\n")} />
            </div>
          ),
        })}
      />
    </div>
  );
}
