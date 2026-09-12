import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { academyStudioError,readAcademyStudioJson } from "../../../../lib/server/academy-studio";
import { consumeAcademyLimit } from "../../../../lib/server/academy-upload-limits";
import { saveAcademyBanner } from "../../../../lib/server/academy-banners";
export async function GET(request:Request){const auth=await requireStudioOwner(request);if(auth.response)return auth.response;const rows=await getD1().prepare("SELECT * FROM academy_banners WHERE organization_id='org_tngo' ORDER BY slot").all();return Response.json({banners:rows.results},{headers:{'cache-control':'private, no-store'}});}
export async function POST(request:Request){const auth=await requireStudioOwner(request,{sameOrigin:true});if(auth.response)return auth.response;try{await consumeAcademyLimit(`banner:${auth.actor}`,20,60);const input=await readAcademyStudioJson<Record<string,unknown>>(request);return Response.json({banner:await saveAcademyBanner(input,auth.actor)},{headers:{'cache-control':'private, no-store'}});}catch(e){return academyStudioError(e);}}
