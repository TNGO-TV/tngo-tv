import type { Metadata } from "next";
import ChannelPageShell from "./tv/channel-page-shell";

export const metadata: Metadata = {
  title: "TNGO TV",
  description: "TNGO television.",
  alternates: { canonical: "/" },
};

export default function HomeScreen() {
  return <ChannelPageShell kind="brand" name="TNGO" description="" assets={[]} />;
}
