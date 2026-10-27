import { getCustomerContext } from '../../../../lib/server/customer-context';
import { getD1 } from '../../../../db';
import { betaTokenHash, betaInviteCookie, findBetaInvite, betaRateLimit } from '../../../../lib/server/beta-access';
import { readBoundedJson, brandStudioError } from '../../../../lib/server/brand-studio';
import { sha256Hex } from '../../../../lib/server/crypto';
import { apiError, requireSameOrigin } from '../../../../lib/server/request';
export async function POST(request:Request) {
  const denied=requireSameOrigin(request); if(denied) return denied;
  try {
    const db=getD1();
    await betaRateLimit(db,`invite:ip:${await sha256Hex(request.headers.get('cf-connecting-ip')??'unknown')}`,30);
    const payload=await readBoundedJson<{token?:unknown}>(request,2048);
    const hash=await betaTokenHash(payload.token);
    if(!await findBetaInvite(db,hash)) return apiError('INVITATION_UNAVAILABLE','This invitation is unavailable.',410);
    return Response.json({next:getCustomerContext()?.user?'/beta/accept':'/sign-up?return_to=%2Fbeta%2Faccept'},{headers:{'set-cookie':betaInviteCookie(hash,new URL(request.url).protocol==='https:'),'cache-control':'private, no-store','referrer-policy':'no-referrer'}});
  }catch(error){return brandStudioError(error);}
}
