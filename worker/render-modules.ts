// A public cache hit can finish before loading authentication or the application route graph.
import type { OwnerBackupEnv } from "./owner-backup";
import type router from "vinext/server/app-router-entry";
import type { handleCustomerAuthentication as authenticate } from "../lib/server/customer-authentication";

export const handler: typeof router = {
  async fetch(...args) {
    const { default: router } = await import("vinext/server/app-router-entry");
    return router.fetch(...args);
  },
};

export const handleCustomerAuthentication: typeof authenticate = async (...args) => {
  const { handleCustomerAuthentication } = await import("../lib/server/customer-authentication");
  return handleCustomerAuthentication(...args);
};

export async function ownerBackup(request: Request, env: OwnerBackupEnv) {
  if (new URL(request.url).pathname !== "/api/internal/owner-backup") return null;
  const backup = await import("./owner-backup");
  return backup.ownerBackup(request, env);
}

export const enforceRouteAccess: typeof import("./access-gate").enforceRouteAccess = async (
  ...args
) => {
  const gate = await import("./access-gate");
  return gate.enforceRouteAccess(...args);
};
