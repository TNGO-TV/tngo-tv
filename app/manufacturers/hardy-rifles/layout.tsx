import type { Metadata } from "next";
import "../official-media-library.css";

export const metadata: Metadata = {
  title: "Hardy Rifles Official Channel | TNGO TV",
  description:
    "The verified Hardy Rifles channel on TNGO TV: model journeys, field stories, owner education and real Hardy video.",
  alternates: { canonical: "/manufacturers/hardy-rifles" },
  openGraph: {
    title: "Hardy Rifles Official Channel | TNGO TV",
    description: "The verified Hardy Rifles channel on TNGO TV: model journeys, precision engineering and owner education.",
    url: "/manufacturers/hardy-rifles",
    images: [{ url: "/hardy/carbon-hunter-hero.webp", alt: "Hardy Carbon Hunter rifle in a dark studio setting" }],
  },
};

export default function HardyChannelLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
