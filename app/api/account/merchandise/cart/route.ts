import { merchandiseRequest } from "../../../../../lib/server/merchandise-http";
export const GET=(request:Request)=>merchandiseRequest(request,(service,account)=>service.cart(account));
export const PUT=(request:Request)=>merchandiseRequest(request,(service,account,input)=>service.saveCart(account,input));
