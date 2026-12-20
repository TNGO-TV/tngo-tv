import { triggerConfiguration } from "./trigger-customer";
import type { TriggerWebEnvironment } from "./trigger-web-auth";

/** Layout/startup configuration only. No routes, storage operations or application services. */
export function triggerWebConfiguration(env: TriggerWebEnvironment) {
  const config = triggerConfiguration(env);
  if (
    !config ||
    !env.TRIGGER_CUSTOMER_CLIENT_ID ||
    !env.TRIGGER_CUSTOMER_ORG_ID ||
    typeof env.TRIGGER_AUTH_STATE?.getByName !== "function" ||
    (env.TRIGGER_SESSION_SECRET?.length ?? 0) < 32
  )
    return null;
  return { ...config, clientIds: [env.TRIGGER_CUSTOMER_CLIENT_ID] };
}
export function triggerWebEnabled(env: TriggerWebEnvironment) {
  return triggerWebConfiguration(env) !== null;
}
