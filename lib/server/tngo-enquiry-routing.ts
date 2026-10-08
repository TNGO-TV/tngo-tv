import { TNGO_ENQUIRY_ROUTES } from "../domain/tngo-enquiries";

export type TngoPipelineRoute = Readonly<{ routeId: string; teamId: number; stageId: number }>;
export type TngoEnquiryRouting = Readonly<{
  companyId: 1; verifiedAt: string; evidenceSha256: string; routes: readonly TngoPipelineRoute[];
}>;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value: Record<string, unknown>, expected: string[]) => Object.keys(value).sort().join(",") === expected.sort().join(",");
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;

/**
 * Server-installed verification receipt, never browser input. Installation must
 * follow native company/team/stage verification AND an upgraded bridge contract.
 * Parsing a receipt does not perform or claim a live provider verification.
 */
export function parseTngoEnquiryRouting(value: unknown): TngoEnquiryRouting | null {
  if (typeof value !== "string" || value.length > 8192) return null;
  try {
    const input: unknown = JSON.parse(value);
    if (!record(input) || !keys(input, ["schemaVersion", "companyId", "bridgeContract", "verifiedAt", "evidenceSha256", "routes"])
      || input.schemaVersion !== 1 || input.companyId !== 1 || input.bridgeContract !== "tngo-symbolic-routes-v1"
      || typeof input.verifiedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(input.verifiedAt)
      || !Number.isFinite(Date.parse(input.verifiedAt)) || new Date(input.verifiedAt).toISOString() !== input.verifiedAt
      || Date.parse(input.verifiedAt) > Date.now()
      || typeof input.evidenceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(input.evidenceSha256)
      || !Array.isArray(input.routes) || !input.routes.length || input.routes.length > TNGO_ENQUIRY_ROUTES.length) return null;
    const seen = new Set<string>();
    const routes: TngoPipelineRoute[] = [];
    for (const route of input.routes) {
      if (!record(route) || !keys(route, ["routeId", "teamId", "stageId"])
        || typeof route.routeId !== "string" || !TNGO_ENQUIRY_ROUTES.some(item => item.id === route.routeId)
        || seen.has(route.routeId) || !positive(route.teamId) || !positive(route.stageId)) return null;
      seen.add(route.routeId);
      routes.push(Object.freeze({ routeId: route.routeId, teamId: route.teamId, stageId: route.stageId }));
    }
    return Object.freeze({ companyId: 1, verifiedAt: input.verifiedAt, evidenceSha256: input.evidenceSha256, routes: Object.freeze(routes) });
  } catch { return null; }
}
