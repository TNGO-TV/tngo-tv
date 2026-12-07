import React from "react";
import Link, { PublicAnchor } from "../figma-layouts/visitor-navigation";
import policies from "./policies.json";

export const metadata = {
  title: "Policies | TNGO TV",
  alternates: { canonical: "/legal" },
};

const POLICY_SUMMARIES: Record<string, string> = {
  terms: "Eligibility, viewing and learning terms, upload warranties, and governing law.",
  privacy: "How The Tactical Nation, Inc. handles account, viewing, learning, and enquiry data.",
  community: "Lawful firearms content standards, disclosures, review process, and appeals.",
  copyright: "Copyright complaints, counter-notices, urgent removals, and reporting channels.",
  creators: "Voluntary contributor participation, retained media ownership, and publication scope.",
};

export default function LegalIndex() {
  return (
    <main id="main-content" className="tngo-legal-r1">
      <section className="py-10 lg:py-14">
        <div className="lg-container">
          <header className="border-b border-[#262A30] pb-8">
            <div className="lg-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
              <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
              <span>THE TACTICAL NATION, INC.</span>
            </div>
            <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
              Legal &amp; Policies
            </h1>
            <p className="mt-3 max-w-2xl text-base text-[#9CA3AF]">
              Governing policies for TNGO.TV viewing, TNGO Academy, Social, and Studio workspaces.
            </p>
          </header>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
            {policies.map((policy, idx) => (
              <Link
                key={policy.key}
                href={`/legal/${policy.key}`}
                className="group flex flex-col justify-between gap-4 border border-[#262A30] bg-[#141619] p-6 transition-colors hover:border-[#C8E600]"
              >
                <div>
                  <span className="lg-mono text-xs font-semibold text-[#C8E600]">0{idx + 1}</span>
                  <h2 className="mt-2 text-xl font-bold text-white group-hover:text-[#C8E600]">
                    {policy.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
                    {POLICY_SUMMARIES[policy.key] ?? "Read the full TNGO policy document."}
                  </p>
                </div>
                <span className="lg-mono text-xs font-semibold uppercase tracking-wider text-[#C8E600]">
                  Read Policy →
                </span>
              </Link>
            ))}
          </div>

          <section className="mt-10 border border-[#262A30] bg-[#141619] p-6">
            <div className="lg-mono text-xs font-semibold uppercase tracking-wider text-[#C8E600]">
              COMPLIANCE &amp; REPORTING DESKS
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-[#9CA3AF] sm:grid-cols-3">
              <div>
                <div className="font-semibold text-white">General &amp; Reviews</div>
                <PublicAnchor
                  href="mailto:content@tngo.tv"
                  className="mt-1 inline-block text-[#C8E600]"
                >
                  content@tngo.tv
                </PublicAnchor>
              </div>
              <div>
                <div className="font-semibold text-white">Privacy Requests</div>
                <PublicAnchor
                  href="mailto:privacy@tngo.tv"
                  className="mt-1 inline-block text-[#C8E600]"
                >
                  privacy@tngo.tv
                </PublicAnchor>
              </div>
              <div>
                <div className="font-semibold text-white">Copyright &amp; Violations</div>
                <PublicAnchor
                  href="mailto:copyright@tngo.tv"
                  className="mt-1 inline-block text-[#C8E600]"
                >
                  copyright@tngo.tv
                </PublicAnchor>
              </div>
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}
