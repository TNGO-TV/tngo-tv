import type { Metadata } from "next";
import { NetworkFrame } from "../../tv/network-frame";

export const metadata: Metadata = { title: "Creator example | TNGO TV", alternates: { canonical: "/creators/example" } };

const brands = [
  ["/brands/pof-usa", "POF USA"],
  ["/brands/hardy-rifles", "Hardy Rifles"],
  ["/brands/archon-firearms", "Archon Firearms"],
  ["/brands/grayboe-rifle-stocks", "Grayboe Rifle Stocks"],
] as const;

export default function CreatorExample() {
  return <NetworkFrame title="Creator channel" line="Creator example." verified current="/creators/example" lower={[["/", "Home"], ...brands]} />;
}
