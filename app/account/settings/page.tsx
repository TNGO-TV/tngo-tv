import { requireCustomerUser } from "../../customer-auth";
import { env } from "cloudflare:workers";
import {
  customerConfiguration,
  type CustomerEnvironment,
} from "../../../lib/server/customer-configuration";
import { SettingsFrame } from "./settings-frame";
import "../../invite/invite.css";
import "./settings.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Settings | TNGO TV" };
export default async function AccountSettings() {
  await requireCustomerUser("/account/settings");
  return <SettingsFrame enabled={customerConfiguration(env as CustomerEnvironment).enabled} />;
}
