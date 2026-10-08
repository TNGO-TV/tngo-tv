import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { createCommittedAcademyOrderSource } from "./odoo-academy-order-source";
import { getOdooBookByStorefrontKey, getOdooBookCatalog, storeOdooBusinessCatalogSnapshot } from "./odoo-business-catalog";
import { createOdooOrderProjection } from "./odoo-order-projection";

type ProjectionOptions = Parameters<typeof createOdooOrderProjection>[0];
type ProjectionService = ReturnType<typeof createOdooOrderProjection>;
export type TngoBusinessInterfaceOptions = {
  /** Trusted server mapping reader. No product or partner is inferred when absent. */
  orderMappings?: ProjectionOptions["mappings"];
};

function serverOnly() {
  if (typeof window !== "undefined") throw new Error("SERVER_ONLY");
}

/**
 * Server composition for future authorized Studio/bridge callers. No public route,
 * tenant transport, scheduler, financial action or native payment writer is installed.
 */
export function createTngoBusinessInterface(options: TngoBusinessInterfaceOptions = {}) {
  serverOnly();
  const source = () => {
    serverOnly();
    return createCommittedAcademyOrderSource({ db: getD1().withSession("first-primary") });
  };
  const projection = () => createOdooOrderProjection({
    bucket: env.BUCKET,
    source: source(),
    mappings: options.orderMappings ?? { get: async () => null },
  });
  return {
    capabilities: Object.freeze({
      companyId: 1 as const, websiteId: 1 as const, mode: "test" as const,
      catalogue: "private_snapshot" as const,
      orderProjection: "draft_only" as const,
      tenantTransport: "not_configured" as const,
    }),
    books: {
      list: () => getOdooBookCatalog(env.BUCKET),
      get: (storefrontKey: string) => getOdooBookByStorefrontKey(env.BUCKET, storefrontKey),
      storeSnapshot: (input: unknown) => storeOdooBusinessCatalogSnapshot(env.BUCKET, input),
    },
    orders: {
      readNative: (orderId: string) => source().get(orderId),
      getReconciliation: (orderId: string) => projection().get(orderId),
      prepare: (orderId: string) => projection().prepare(orderId),
      begin: (input: Parameters<ProjectionService["begin"]>[0]) => projection().begin(input),
      reconcile: (input: Parameters<ProjectionService["reconcile"]>[0]) => projection().reconcile(input),
    },
  };
}
