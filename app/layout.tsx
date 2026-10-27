import {odooEnabled} from '../lib/server/odoo-enabled';
import {OdooAvailabilityProvider} from './odoo-availability';
import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../lib/server/clerk-configuration";
import { CustomerSession } from "./account/account-panel";
import type { Metadata, Viewport } from "next";
import { SiteAnalytics } from "./analytics/site-analytics";
import { PolicyFooter } from "./legal/policy-footer";
import { AppLifecycle } from "./install/app-lifecycle";
import { LayoutLabels } from "./layout-labels";
import "./globals.css";
import "./v11.css";
import "./broadcast.css";
import "./brand-typography.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://tngo.tv"),
  title: "TNGO TV — Independent Firearms Media",
  description:
    "Independent reporting, Academy education, equal creator economics, shooting sports, events and verified official brand channels—built for shooters.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.svg?v=20261008", apple: "/icons/apple-touch-icon.png?v=20261008" },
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
  themeColor: "#0B0D0C",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const config = clerkConfiguration(env as ClerkEnvironment);
  const content = <OdooAvailabilityProvider enabled={odooEnabled()}>{children}<PolicyFooter /><AppLifecycle /><SiteAnalytics /><LayoutLabels /></OdooAvailabilityProvider>;
  return (
    <html lang="en">
      <body>
        {config.enabled ? <CustomerSession publishableKey={config.publishableKey}>{content}</CustomerSession> : content}
      </body>
    </html>
  );
}
