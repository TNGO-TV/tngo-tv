// A public cache hit can finish before loading Clerk or the application route graph.
import type router from "vinext/server/app-router-entry";
import type { handleCustomerAuthentication as authenticate } from "../lib/server/clerk-customer";

export const handler: typeof router = {
  async fetch(...args) {
    const { default: router } = await import("vinext/server/app-router-entry");
    return router.fetch(...args);
  },
};

export const handleCustomerAuthentication: typeof authenticate = async (...args) => {
  const { handleCustomerAuthentication } = await import("../lib/server/clerk-customer");
  return handleCustomerAuthentication(...args);
};
