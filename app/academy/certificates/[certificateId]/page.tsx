import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireCustomerUser } from "../../../customer-auth";
import { d1Certificates } from "../../../../lib/server/academy-d1";
import { AcademyPageHead } from "../../_ui/course-card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Certificate | TNGO Academy" };

/** A certificate the signed-in member earned, with its download. */
export default async function CertificatePage({
  params,
}: {
  params: Promise<{ certificateId: string }>;
}) {
  const { certificateId } = await params;
  const user = await requireCustomerUser(
    `/academy/certificates/${encodeURIComponent(certificateId)}`,
  );
  const certificate = (await d1Certificates(user.accountUserId)).find(
    (item) => String(item.id) === certificateId,
  );
  if (!certificate) notFound();
  return (
    <main id="main-content" className="tv-surface">
      <AcademyPageHead
        crumbs={[
          { label: "Academy", href: "/academy" },
          { label: "My learning", href: "/academy/library" },
          { label: "Certificate" },
        ]}
        eyebrow="Academy"
        title="Certificate"
      />
      <section className="tv-section">
        <div className="tv-container tv-container--narrow">
          <article className="tv-panel grid gap-6 p-8 lg:p-12" aria-labelledby="certificate-title">
            <p className="tv-eyebrow">Certificate of completion</p>
            <h2 id="certificate-title" className="tv-h2">
              {certificate.title}
            </h2>
            <dl className="grid gap-4 sm:grid-cols-3">
              {[
                ["Awarded to", user.displayName],
                ["Issued", certificate.issuedAt.slice(0, 10)],
                ["Certificate", certificate.id],
              ].map(([term, value]) => (
                <div key={term}>
                  <dt className="tv-mono text-xs text-tv-subdued">{term}</dt>
                  <dd className="mt-1 break-all text-sm font-semibold text-white">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="tv-actions">
              <a
                className="tv-btn-lime"
                href={`/api/academy/certificates/${encodeURIComponent(certificate.id)}`}
              >
                Download certificate
              </a>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}
