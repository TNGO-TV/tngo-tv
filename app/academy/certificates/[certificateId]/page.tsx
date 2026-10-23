import { notFound } from "next/navigation";
import { requireCustomerUser } from "../../../customer-auth";
import { learnerCertificates } from "../../../../lib/server/odoo/certificates";
export default async function CertificatePage({ params }: { params: Promise<{ certificateId: string }> }) {
  const { certificateId } = await params;
  const user = await requireCustomerUser(`/academy/certificates/${encodeURIComponent(certificateId)}`);
  const certificate = (await learnerCertificates(user.email)).find((item) => String(item.id) === certificateId);
  if (!certificate) notFound();
  return <main className="taPage acLight"><h1>Certificate</h1><section className="acCheckoutPanel"><h2>{certificate.title}</h2><p>{user.displayName}</p><time>{certificate.issuedAt.slice(0, 10)}</time><strong>{certificate.score}%</strong><a className="taBtn" href={certificate.downloadUrl}>Download certificate</a></section></main>;
}
