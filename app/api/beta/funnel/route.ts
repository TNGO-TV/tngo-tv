import {env} from 'cloudflare:workers';
import {getD1} from '../../../../db';
import {getCustomerContext} from '../../../../lib/server/customer-context';
import {requireSameOrigin,apiError} from '../../../../lib/server/request';
import {readBoundedJson,brandStudioError} from '../../../../lib/server/brand-studio';
import {recordBetaFunnel,type BetaAnalyticsEnvironment} from '../../../../lib/server/beta-funnel';
import {betaRateLimit} from '../../../../lib/server/beta-access';
/** Only the signup completion signal is client writable. Other events require server success hooks. */
export async function POST(request:Request){const denied=requireSameOrigin(request);if(denied)return denied;const user=getCustomerContext()?.user;if(!user)return apiError('SIGN_IN_REQUIRED','Sign in.',401);try{const data=await readBoundedJson<{event?:string}>(request,1024);if(data.event!=='signup_completed')return apiError('EVENT_INVALID','Event unavailable.',400);await betaRateLimit(getD1(),`funnel:${user.accountUserId}`,10);await recordBetaFunnel(getD1(),env as BetaAnalyticsEnvironment,'signup_completed',user.accountUserId);return Response.json({received:true});}catch(error){return brandStudioError(error);}}
