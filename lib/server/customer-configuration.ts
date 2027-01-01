// Compatibility module name retained for server layout imports during the cutover.
// No legacy SDK, keys, or identity lookup is used.
import { triggerWebEnabled } from "./trigger-web-config";
import type { TriggerWebEnvironment } from "./trigger-web-auth";
export type CustomerEnvironment = TriggerWebEnvironment;
export function customerConfiguration(env: TriggerWebEnvironment) {
  const enabled = triggerWebEnabled(env);
  return { enabled, configured: enabled, publishableKey: enabled ? "trigger" : "" };
}
