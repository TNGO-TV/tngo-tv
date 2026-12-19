import { publicRobots } from "../lib/domain/public-indexing";
import { SkipLink } from "./ui/skip-link";
import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../lib/server/clerk-configuration";
import { CustomerSession } from "./account/account-panel";
import type { Metadata, Viewport } from "next";
import { ReferralOrigin } from "./outbound-link";
import { SiteAnalytics } from "./analytics/site-analytics";
import { PolicyFooter } from "./legal/policy-footer";
import { AppLifecycle } from "./install/app-lifecycle";
import { SiteFrame } from "./site-frame";
import { embedRequest } from "../lib/server/embed-client";
import { headers } from "next/headers";
import { DeviceHintProvider } from "./device-hint";
import { AgeConfirmationProvider } from "./age-gate";
import { ageConfirmedFromCookie } from "../lib/domain/age-confirmation";
import { deviceFromRequest } from "./viewport";
import "./globals.css";
import "./ui/kit.css";
import "./v11.css";
import "./broadcast.css";
import "./brand-typography.css";

// Use these paths directly in the head so every TNGO host serves its own icons.
const siteIcons = {
  icon: "/favicon.svg?v=20261008",
  apple: "/icons/apple-touch-icon.png?v=20261008",
};

const baseMetadata: Metadata = {
  metadataBase: new URL("https://tngo.tv"),
  title: "TNGO TV — Independent Firearms Media",
  description:
    "Independent reporting, Academy education, equal creator economics, shooting sports, events and verified official brand channels—built for shooters.",
  robots: publicRobots(),
};

export function generateMetadata(): Metadata {
  return { ...baseMetadata, robots: publicRobots(env.TNGO_PUBLIC_INDEXING_ENABLED) };
}

export const viewport: Viewport = {
  themeColor: "#0B0D0C",
  colorScheme: "dark",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  if (embedRequest.getStore())
    return (
      <html lang="en">
        <body>{children}</body>
      </html>
    );
  const config = clerkConfiguration(env as ClerkEnvironment);
  // Phones get the phone frame in the first HTML; the browser corrects any wrong guess.
  const requestHeaders = await headers();
  const device = deviceFromRequest(requestHeaders);
  const content = (
    <AgeConfirmationProvider confirmed={ageConfirmedFromCookie(requestHeaders.get("cookie"))}>
      <DeviceHintProvider device={device}>
        <SiteFrame>
          {children}
          <PolicyFooter />
        </SiteFrame>
        <div className="appLifecycleUpdates">
          <AppLifecycle />
        </div>
        <SiteAnalytics />
      </DeviceHintProvider>
    </AgeConfirmationProvider>
  );
  const host = requestHeaders.get("host");
  const framedContent =
    host === "shop.tngo.tv" || host === "www.tngo.tv" ? (
      <ReferralOrigin origin={`https://${host}`}>{content}</ReferralOrigin>
    ) : (
      content
    );
  return (
    <html lang="en">
      <head>
        <link rel="icon" href={siteIcons.icon} />
        <link rel="apple-touch-icon" href={siteIcons.apple} />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
          href="/fonts/Barlow-400-latin.woff2"
        />
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
          href="/fonts/BarlowCondensed-700-latin.woff2"
        />
      </head>
      <body>
        <SkipLink />
        {config.enabled ? (
          <CustomerSession publishableKey={config.publishableKey}>{framedContent}</CustomerSession>
        ) : (
          framedContent
        )}
      </body>
    </html>
  );
}
