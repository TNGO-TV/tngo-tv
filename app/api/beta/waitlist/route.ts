import { env } from 'cloudflare:workers';
import { getD1 } from '../../../../db';
import { requestBetaAccess } from '../../../../lib/server/beta-access';
import { unavailableEmailTransport } from '../../../../lib/server/email/transport';
import { brandStudioError,readBoundedJson } from '../../../../lib/server/brand-studio';
import { requireSameOrigin } from '../../../../lib/server/request';
export async function POST(request:Request) {
 const denied=requireSameOrigin(request);if(denied)return denied;
 try {
  const input=await readBoundedJson<{email?:unknown;role?:unknown}>(request,2048);
  await requestBetaAccess(getD1(),{email:input.email,role:input.role},request.headers.get('cf-connecting-ip')??'unknown',unavailableEmailTransport,env.TNGO_BOOTSTRAP_OWNER_EMAIL??'');
  return Response.json({received:true},{status:202,headers:{'cache-control':'private, no-store'}});
 }catch(error){return brandStudioError(error);}
}
