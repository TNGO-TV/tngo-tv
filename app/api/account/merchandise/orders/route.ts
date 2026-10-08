import { merchandiseRequest } from "../../../../../lib/server/merchandise-http";
export const POST=(request:Request)=>merchandiseRequest(request,(service,account,input)=>service.prepare(account,input));
export const GET=(request:Request)=>merchandiseRequest(request,(service,account)=>service.orders(account));
