import { getD1 } from '../../../../../db';
import { requireBetaOwner as requireStudioOwner } from '../../../../../lib/server/beta-auth';
import { brandStudioError,readBoundedJson } from '../../../../../lib/server/brand-studio';
import { importBetaInvites } from '../../../../../lib/server/beta-delivery';
export async function POST(request:Request){const auth=await requireStudioOwner(request,{sameOrigin:true});if(auth.response)return auth.response;try{const body=await readBoundedJson<{csv?:unknown;commit?:boolean}>(request,600000);const rows=await importBetaInvites(getD1(),typeof body.csv==='string'?body.csv:'',auth.actor,body.commit===true);return Response.json({rows,queued:body.commit===true},{headers:{'cache-control':'private, no-store'}});}catch(error){return brandStudioError(error);}}
