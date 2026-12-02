import { notFound } from "next/navigation";
import { bindDevices } from "../../../figma-layouts/bind";
import { bindFooter } from "../../../figma-layouts/footer";
import { FigmaLayoutView, type RouteLayouts } from "../../../figma-layouts/figma-layout-view";
import data from "../../../figma-layouts/data/academy--certificates--_certificateId.json";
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
  const layouts = data as unknown as RouteLayouts;
  const bindings = bindDevices(layouts, (tree, set) => {
    set(tree.textNamed(tree.root, "Certificate"), { heading: "h1" });
    const panel = tree.section("Certificate of completion")!;
    set(tree.textNamed(panel, "Certificate of completion"), { heading: "h2" });
    set(tree.textNamed(panel, "Course title"), {
      text: [certificate.title, user.displayName, certificate.issuedAt.slice(0, 10), certificate.id]
        .filter(Boolean)
        .join(" · "),
      cmsText: true,
      grow: true,
    });
    const button = tree.descendants(panel).find((node) => node.text === "Download certificate");
    if (button?.parent)
      set(tree.byId.get(button.parent), {
        href: "/api/academy/certificates/" + encodeURIComponent(certificate.id),
        label: "Download certificate",
      });
    bindFooter(tree, set);
  });
  return <FigmaLayoutView layouts={layouts} bindings={bindings} />;
}
