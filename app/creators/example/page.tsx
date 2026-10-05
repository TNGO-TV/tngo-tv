import type { Metadata } from "next";
import { NetworkFrame } from "../../tv/network-frame";

export const metadata: Metadata = { title: "Creator example | TNGO TV", alternates: { canonical: "/creators/example" } };

export default function CreatorExample() {
  return <NetworkFrame title="Creator channel" line="Creator example." verified lower={[["/", "Home"]]} />;
}
