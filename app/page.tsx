import type { Metadata } from "next";
import { NetworkFrame } from "./tv/network-frame";

export const metadata: Metadata = { title: "TNGO TV", description: "TNGO television.", alternates: { canonical: "/" } };

const lower = [
  ["/brands/pof-usa", "POF USA"],
  ["/brands/hardy-rifles", "Hardy Rifles"],
  ["/brands/archon-firearms", "Archon Firearms"],
  ["/brands/grayboe-rifle-stocks", "Grayboe Rifle Stocks"],
  ["/creators/example", "Creator"],
] as const;

export default function HomeScreen() {
  return <NetworkFrame title="TNGO" line="Open a channel or Academy." current="/" lower={lower} />;
}
