import {env} from 'cloudflare:workers';
import {getD1} from '../../../../../db';
import {requireBetaOwner as requireStudioOwner} from '../../../../../lib/server/beta-auth';
import {betaFunnelCounts,flushBetaFunnel,type BetaAnalyticsEnvironment} from '../../../../../lib/server/beta-funnel';
export async function GET(request:Request){const auth=await requireStudioOwner(request);if(auth.response)return auth.response;return Response.json({counts:await betaFunnelCounts(getD1())},{headers:{'cache-control':'private, no-store'}});}
export async function POST(request:Request){const auth=await requireStudioOwner(request,{sameOrigin:true});if(auth.response)return auth.response;return Response.json(await flushBetaFunnel(getD1(),env as BetaAnalyticsEnvironment),{headers:{'cache-control':'private, no-store'}});}
