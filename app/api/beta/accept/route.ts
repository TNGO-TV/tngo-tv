import { recordBetaFunnel,type BetaAnalyticsEnvironment } from '../../../../lib/server/beta-funnel';
import { env } from 'cloudflare:workers';
import { sendTngoEmail } from '../../../../lib/server/email/messages';
import type { SesEnvironment } from '../../../../lib/server/email/ses';
import { getD1 } from '../../../../db';
import { getCustomerContext } from '../../../../lib/server/customer-context';
import { acceptBetaInvite,betaCookieHash,betaInviteCookie } from '../../../../lib/server/beta-access';
import { brandStudioError } from '../../../../lib/server/brand-studio';
import { apiError, requireSameOrigin } from '../../../../lib/server/request';
export async function POST(request:Request) {
  const denied=requireSameOrigin(request);if(denied)return denied;
  const user=getCustomerContext()?.user;
  if(!user)return apiError('SIGN_IN_REQUIRED','Sign in with your invited email.',401);
  try {
    const result=await acceptBetaInvite(getD1(),betaCookieHash(request),user);
    try{await recordBetaFunnel(getD1(),env as BetaAnalyticsEnvironment,'invite_accepted',user.accountUserId);}catch{/* Grant remains committed. */}
    try{await sendTngoEmail(env as SesEnvironment,'welcome',{to:user.email,accountUserId:user.accountUserId,url:new URL(result.next,request.url).href});}catch{/* Acceptance remains committed if delivery is unavailable. */}
    return Response.json(result,{status:201,headers:{'cache-control':'private, no-store','set-cookie':betaInviteCookie('',new URL(request.url).protocol==='https:')}});
  }catch(error){return brandStudioError(error);}
}
