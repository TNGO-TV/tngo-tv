import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import layouts from "../figma-layouts/data/advertise.json";

export const metadata: Metadata = {
  title: "Advertising & sponsorship enquiries | TNGo",
  description: "Start a conversation with TNGo about a campaign, sponsorship or brand partnership.",
  alternates: { canonical: "/advertise" },
};

/** The approved Advertise frame (228:339 family); the introduction leads to the enquiry form. */
export default function AdvertisePage() {
  const frames = layouts as unknown as RouteLayouts;
  const bindings = bindDevices(frames, (tree, set) => {
    const intro = tree
      .descendants(tree.root)
      .find((node) => node.text?.startsWith("Reach shooters with independent media."));
    set(intro, {
      href: "/enquire?intent=advertising",
      label: "Contact the TNGO team about advertising",
    });
  });
  return (
    <>
      <AgeGateBoundary />
      <FigmaLayoutView layouts={frames} bindings={bindings} />
    </>
  );
}
