import type { Metadata } from "next";
import "../official-media-library.css";

export const metadata: Metadata = {
  title: "Hardy Rifles Official Channel | TNGO TV",
  description:
    "The verified Hardy Rifles channel on TNGO TV: model journeys, field stories, owner education and real Hardy video.",
};

export default function HardyChannelLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
