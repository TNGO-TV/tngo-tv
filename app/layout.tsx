import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./v11.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://tngotv.com"),
  title: "TNGO TV — Independent Firearms Media",
  description:
    "Independent reporting, Academy education, equal creator economics, shooting sports, events and verified official brand channels—built for shooters.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/tngo-logo.png" },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0c0d",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
