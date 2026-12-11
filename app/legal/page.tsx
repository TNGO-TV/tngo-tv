import React from "react";
import Link, { PublicAnchor } from "../visitor-navigation";
import policies from "./policies.json";

export const metadata = {
  title: "Policies & Legal Notices | TNGO TV",
  alternates: { canonical: "/legal" },
};

const POLICY_SUMMARIES: Record<string, string> = {
  terms:
    "Core contract governing account eligibility, memberships, TNGO Academy, TNGO Store, disclaimers, liability limits, and Delaware governing law.",
  privacy:
    "How The Tactical Nation, Inc. collects, uses, shares, and protects personal data, cookies, GPC signals, and U.S. state privacy rights (CCPA/CPRA).",
  community:
    "Standards for lawful firearms and outdoor media, labeling, strict red lines (no illegal conversions, no P2P firearm sales), and enforcement.",
  copyright:
    "U.S. DMCA takedown and counter-notification procedures, Designated Copyright Agent, Repeat Infringer Policy, trademark and abuse reporting.",
  creators:
    "Licensing, rights clearance, FTC disclosures, equal creator revenue payouts, tax forms, and Official Brand Channel terms.",
};

const SUPPLEMENTAL_NOTICES = [
  {
    id: "age-verification",
    code: "A",
    title: "Age & Access Policy (18+ / 21+)",
    body: "Access to TNGO TV and TNGO Store requires you to be at least 18 years old, and 21+ where required by federal or state law for specific regulated products or courses.",
  },
  {
    id: "billing-refunds",
    code: "B",
    title: "Billing, Subscriptions & Refunds Policy",
    body: "Paid memberships renew automatically at the end of each billing cycle unless canceled in Account Settings prior to renewal. TNGO Academy digital courses are delivered immediately upon purchase and are non-refundable once accessed except as required by law. Unused, unopened non-regulated merchandise sold directly by The Tactical Nation, Inc. may be returned within 30 days of delivery; regulated items (ammunition, serialized firearms/receivers, and opened optics) are final sale unless defective on arrival.",
  },
  {
    id: "regulated-commerce",
    code: "C",
    title: "Firearms, Regulated Commerce & Export Control (ITAR / EAR)",
    body: "Private peer-to-peer buying, selling, or trading of firearms, receivers, NFA items, or ammunition through community posts, comments, or direct messages is strictly prohibited. Any regulated item sold through TNGO Store complies with all U.S. federal, state, and local laws, including mandatory FFL dealer transfer and Form 4473 / NICS background checks. Members and Brands are responsible for complying with U.S. ITAR and EAR export control regulations.",
  },
  {
    id: "acceptable-use",
    code: "D",
    title: "Acceptable Use, Security & Anti-Scraping Policy",
    body: "Automated scraping, harvesting of Member data, unauthorized API access, credential stuffing, or using TNGO TV video, audio, or Academy content to train AI or machine-learning models without express written consent from The Tactical Nation, Inc. is strictly prohibited. Report security vulnerabilities responsibly to security@tngo.tv.",
  },
  {
    id: "law-enforcement",
    code: "E",
    title: "Law Enforcement & Legal Process Policy",
    body: "The Tactical Nation, Inc. requires valid, binding legal process (such as a subpoena, court order, or search warrant issued under applicable U.S. law) before disclosing non-public Member account records, except in genuine emergencies involving imminent threat of death or serious physical injury. Formal legal process must be served on our Delaware Registered Agent or sent to legal@tngo.tv.",
  },
  {
    id: "accessibility",
    code: "F",
    title: "Accessibility Commitment",
    body: "TNGO TV is committed to making our streaming platform, TNGO Academy, and Store accessible, supporting keyboard navigation, readable contrast, and closed captions where available. If you encounter an accessibility barrier, email support@tngo.tv with the page URL and details.",
  },
] as const;

export default function LegalIndex() {
  return (
    <main id="main-content" className="tv-surface">
      <section className="py-10 lg:py-14">
        <div className="tv-container">
          <header className="border-b border-tv-line pb-8">
            <div className="tv-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-tv-lime">
              <span className="h-2 w-2 rounded-full bg-tv-lime" aria-hidden="true" />
              <span>THE TACTICAL NATION, INC.</span>
            </div>
            <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
              Legal &amp; Policies
            </h1>
            <p className="mt-3 max-w-2xl text-base text-tv-muted">
              Governing policies, supplemental legal notices, and regulatory warnings for TNGO TV,
              TNGO Academy, Social, Brand Channels, and TNGO Store (shop.tngo.tv).
            </p>
          </header>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
            {policies.map((policy, idx) => (
              <Link
                key={policy.key}
                href={`/legal/${policy.key}`}
                className="group flex flex-col justify-between gap-4 border border-tv-line bg-tv-panel p-6 transition-colors hover:border-tv-lime"
              >
                <div>
                  <span className="tv-mono text-xs font-semibold text-tv-lime">0{idx + 1}</span>
                  <h2 className="mt-2 text-xl font-bold text-white group-hover:text-tv-lime">
                    {policy.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-tv-muted">
                    {POLICY_SUMMARIES[policy.key] ?? "Read the full TNGO policy document."}
                  </p>
                </div>
                <span className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
                  Read Policy →
                </span>
              </Link>
            ))}
          </div>

          {/* Supplemental Platform Policies from All Policies Hub */}
          <section className="mt-12" aria-label="Supplemental platform policies">
            <div className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
              SUPPLEMENTAL PLATFORM POLICIES
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {SUPPLEMENTAL_NOTICES.map((notice) => (
                <article
                  key={notice.id}
                  id={notice.id}
                  className="border border-tv-line bg-tv-panel p-6"
                >
                  <span className="tv-mono text-xs font-semibold text-tv-lime">
                    NOTICE {notice.code}
                  </span>
                  <h2 className="mt-1.5 text-lg font-bold text-white">{notice.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-tv-muted">{notice.body}</p>
                </article>
              ))}
            </div>
          </section>

          {/* California Proposition 65 & Lead Exposure Warnings */}
          <section
            id="prop-65"
            className="mt-10 border border-tv-lime/40 bg-tv-panel p-6"
            aria-label="California Proposition 65 and Lead Exposure Warnings"
          >
            <div className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
              ⚠ CALIFORNIA PROPOSITION 65 &amp; LEAD EXPOSURE WARNINGS
            </div>
            <div className="mt-4 grid grid-cols-1 gap-6 text-sm leading-relaxed text-tv-muted md:grid-cols-2">
              <div>
                <h2 className="text-base font-bold text-white">Proposition 65 Warning</h2>
                <p className="mt-2">
                  <strong className="text-white">WARNING:</strong> Cancer and Reproductive Harm —{" "}
                  <PublicAnchor
                    href="https://www.P65Warnings.ca.gov"
                    section="legal"
                    target="_blank"
                    rel="noopener"
                    className="text-tv-lime underline"
                  >
                    www.P65Warnings.ca.gov
                  </PublicAnchor>
                  . Products featured or sold through TNGO Store, including firearms, ammunition,
                  optics, and metal components, can expose you to chemicals including lead, which is
                  known to the State of California to cause cancer and birth defects or other
                  reproductive harm.
                </p>
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Lead Exposure Warning</h2>
                <p className="mt-2">
                  Discharging firearms in poorly ventilated areas, cleaning firearms, or handling
                  ammunition may result in exposure to lead and other substances known to cause
                  birth defects, reproductive harm, and other serious physical injury. Maintain
                  adequate ventilation at all times and wash hands thoroughly after exposure.
                  Shooting or cleaning firearms may expose you to lead.
                </p>
              </div>
            </div>
          </section>

          <section className="mt-10 border border-tv-line bg-tv-panel p-6">
            <div className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
              COMPLIANCE, LEGAL &amp; SUPPORT DESKS
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-tv-muted sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <div className="font-semibold text-white">Legal &amp; Process</div>
                <PublicAnchor
                  href="mailto:legal@tngo.tv"
                  className="mt-1 inline-block text-tv-lime"
                >
                  legal@tngo.tv
                </PublicAnchor>
              </div>
              <div>
                <div className="font-semibold text-white">Privacy Requests</div>
                <PublicAnchor
                  href="mailto:privacy@tngo.tv"
                  className="mt-1 inline-block text-tv-lime"
                >
                  privacy@tngo.tv
                </PublicAnchor>
              </div>
              <div>
                <div className="font-semibold text-white">Copyright / DMCA</div>
                <PublicAnchor
                  href="mailto:copyright@tngo.tv"
                  className="mt-1 inline-block text-tv-lime"
                >
                  copyright@tngo.tv
                </PublicAnchor>
              </div>
              <div>
                <div className="font-semibold text-white">Security Disclosure</div>
                <PublicAnchor
                  href="mailto:security@tngo.tv"
                  className="mt-1 inline-block text-tv-lime"
                >
                  security@tngo.tv
                </PublicAnchor>
              </div>
              <div>
                <div className="font-semibold text-white">Member Support</div>
                <PublicAnchor
                  href="mailto:support@tngo.tv"
                  className="mt-1 inline-block text-tv-lime"
                >
                  support@tngo.tv
                </PublicAnchor>
              </div>
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}
