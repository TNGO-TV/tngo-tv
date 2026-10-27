import { env } from 'cloudflare:workers';
import { getD1 } from '../../../../../db';
import { requireBetaOwner as requireStudioOwner } from '../../../../../lib/server/beta-auth';
import { dispatchBetaInvite } from '../../../../../lib/server/beta-delivery';
import { sesReadiness,type SesEnvironment } from '../../../../../lib/server/email/ses';
export async function GET(request:Request){const auth=await requireStudioOwner(request);if(auth.response)return auth.response;try{return Response.json(await sesReadiness(env as SesEnvironment),{headers:{'cache-control':'private, no-store'}});}catch{return Response.json({ready:false,reason:'SES bindings unavailable'},{status:503});}}
export async function POST(request:Request){const auth=await requireStudioOwner(request,{sameOrigin:true});if(auth.response)return auth.response;try{return Response.json(await dispatchBetaInvite(getD1(),env as SesEnvironment,new URL(request.url).origin),{headers:{'cache-control':'private, no-store'}});}catch{return Response.json({blocked:true,reason:'SES bindings unavailable'},{status:503});}}
