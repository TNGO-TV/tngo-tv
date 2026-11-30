import { notFound } from "next/navigation";
import "../../_ui/tiles.css";
import { requireCustomerUser } from "../../../customer-auth";
import { d1Certificates } from "../../../../lib/server/academy-d1";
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
    <main className="taPage acLight">
      <h1>Certificate</h1>
      <section className="acCheckoutPanel">
        <h2>{certificate.title}</h2>
        <p>{user.displayName}</p>
        <time>{certificate.issuedAt.slice(0, 10)}</time>
        <a
          className="taBtn"
          href={`/api/academy/certificates/${encodeURIComponent(certificate.id)}`}
        >
          Download certificate
        </a>
      </section>
    </main>
  );
}
