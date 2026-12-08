import React from "react";
import Link from "../../visitor-navigation";
import { notFound } from "next/navigation";
import policies from "../policies.json";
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
      className="tv-surface"
      data-policy-version={document.version}
      data-policy-status={document.status}
      data-policy-sha256={document.sha256}
    >
      <div className="py-10 lg:py-14">
        <div className="tv-container">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-tv-line pb-4">
            <Link href="/legal" className="tv-btn-ghost">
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
                      ? "border border-tv-lime bg-tv-panel px-3 py-1.5 text-xs font-bold text-tv-lime"
                      : "border border-tv-line bg-tv-panel px-3 py-1.5 text-xs font-semibold text-tv-muted hover:border-tv-lime hover:text-white"
                  }
                >
                  {item.title}
                </Link>
              ))}
            </nav>
          </div>

          <article className="border border-tv-line bg-tv-panel p-6 sm:p-10">
            <header className="mb-8 border-b border-tv-line pb-6">
              <div className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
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
