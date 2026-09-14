import { notFound } from "next/navigation";
import policies from "../policies.json";
import { PolicyDocument } from "../policy-document";

export async function generateMetadata({ params }: { params: Promise<{ policy: string }> }) {
  const { policy } = await params;
  const document = policies.find((item) => item.key === policy);
  return { title: document ? `${document.title} | TNGO TV` : "Policy not found | TNGO TV" };
}

export default async function PolicyPage({ params }: { params: Promise<{ policy: string }> }) {
  const { policy } = await params;
  const document = policies.find((item) => item.key === policy);
  if (!document) notFound();
  return <article data-policy-version="1.0" data-policy-sha256={document.sha256}><PolicyDocument markdown={document.markdown} /></article>;
}
