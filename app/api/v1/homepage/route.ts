import { publicHomepage } from '../../../../lib/server/homepage';
export async function GET(){try{return Response.json({content:await publicHomepage()},{headers:{'cache-control':'no-store'}});}catch{return Response.json({error:'HOMEPAGE_UNAVAILABLE'},{status:503,headers:{'cache-control':'no-store'}});}}
