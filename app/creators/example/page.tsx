import type { Metadata } from "next";
import ChannelPageShell from "../../tv/channel-page-shell";

export const metadata: Metadata = {
  title: "Creator example | TNGO TV",
  alternates: { canonical: "/creators/example" },
};

export default function CreatorExample() {
  return <ChannelPageShell kind="creator" name="Creator channel" description="" assets={[]} />;
}
