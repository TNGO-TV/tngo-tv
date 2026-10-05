import type { Metadata } from "next";
import { NetworkFrame } from "./tv/network-frame";

export const metadata: Metadata = { title: "TNGO TV", description: "TNGO television.", alternates: { canonical: "/" } };

export default function HomeScreen() {
  return <NetworkFrame title="Television" line="Open a channel or Academy." />;
}
