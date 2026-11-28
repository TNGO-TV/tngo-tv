import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../../../lib/server/clerk-configuration";
import { SettingsFrame } from "./settings-frame";
import "../../invite/invite.css";
import "./settings.css";
export const metadata = { title: "Settings | TNGO" };
export default function AccountSettings() {
  return <SettingsFrame enabled={clerkConfiguration(env as ClerkEnvironment).enabled} />;
}
