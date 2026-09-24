import { notFound } from "next/navigation";
import { PolicyDocument } from "../policy-document";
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
  return <>
    {document.status === "candidate" && <p role="note">Policy review copy — not yet effective.</p>}
    <article data-policy-version={document.version} data-policy-status={document.status} data-policy-sha256={document.sha256}>
      <PolicyDocument markdown={document.markdown} />
    </article>
  </>;
}
