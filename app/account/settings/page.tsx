import { requireCustomerUser } from "../../customer-auth";
import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../../../lib/server/clerk-configuration";
import { SettingsFrame } from "./settings-frame";
import "../../invite/invite.css";
import "./settings.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Settings | TNGO TV" };
export default async function AccountSettings() {
  await requireCustomerUser("/account/settings");
  return <SettingsFrame enabled={clerkConfiguration(env as ClerkEnvironment).enabled} />;
}
