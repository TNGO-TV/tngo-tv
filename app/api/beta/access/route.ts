import { env } from 'cloudflare:workers';
import { getD1 } from '../../../../db';
import { betaAccessStatus } from '../../../../lib/server/beta-gate';
import { betaGateEnabled,betaOnboarding,type BetaRole } from '../../../../lib/domain/beta';
export async function GET() {
 const status=await betaAccessStatus(getD1());
 return Response.json({gate:betaGateEnabled((env as {BETA_GATE?:string}).BETA_GATE),...status,next:status.role?betaOnboarding[status.role as BetaRole]??'/studio':null},{headers:{'cache-control':'private, no-store'}});
}
