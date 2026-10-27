export function GET(){return Response.json({message:'This endpoint is retired.'},{status:410,headers:{'cache-control':'no-store'}});}
export const POST=GET;
export const PATCH=GET;
