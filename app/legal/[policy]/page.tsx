import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import policies from "../policies.json";
import { PolicyDocument } from "../policy-document";
import { resolvePolicyRevision, type PolicySelectors } from "../policy-registry";
import "../legal-redesign.css";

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

  const blocks = document.markdown.trim().split(/\n\s*\n/);
  const heading = blocks[0]?.startsWith("# ") ? blocks.shift()!.slice(2) : document.title;
  const versionLine = blocks[0]?.startsWith("Version ")
    ? blocks.shift()!
    : `Version ${document.version}`;
  const version =
    (document.status === "candidate" ? "Review copy, not yet effective. " : "") +
    versionLine.replace(" | ", " · ");

  return (
    <main
      id="main-content"
      className="tngo-legal-r1"
      data-policy-version={document.version}
      data-policy-status={document.status}
      data-policy-sha256={document.sha256}
    >
      <div className="py-10 lg:py-14">
        <div className="lg-container">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#262A30] pb-4">
            <Link href="/legal" className="lg-btn-ghost">
              ← All Policies
            </Link>
            <nav aria-label="All policies" className="flex flex-wrap gap-2">
              {policies.map((item) => (
                <Link
                  key={item.key}
                  href={`/legal/${item.key}`}
                  aria-current={item.key === policy ? "page" : undefined}
                  className={
                    item.key === policy
                      ? "border border-[#C8E600] bg-[#141619] px-3 py-1.5 text-xs font-bold text-[#C8E600]"
                      : "border border-[#262A30] bg-[#141619] px-3 py-1.5 text-xs font-semibold text-[#9CA3AF] hover:border-[#C8E600] hover:text-white"
                  }
                >
                  {item.title}
                </Link>
              ))}
            </nav>
          </div>

          <article className="border border-[#262A30] bg-[#141619] p-6 sm:p-10">
            <header className="mb-8 border-b border-[#262A30] pb-6">
              <div className="lg-mono text-xs font-semibold uppercase tracking-wider text-[#C8E600]">
                {version}
              </div>
              <h1 className="mt-2 text-3xl font-bold leading-tight tracking-[-0.025em] text-white sm:text-4xl">
                {heading}
              </h1>
            </header>

            <div className="lg-prose">
              <PolicyDocument markdown={blocks.join("\n\n")} />
            </div>
          </article>
        </div>
      </div>
    </main>
  );
}
