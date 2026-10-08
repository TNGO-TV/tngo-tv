import { getD1 } from "../../../../db";
import { createAdvertisingAccountingHttp } from "../../../../lib/server/advertising-accounting-http";
// Default composition reads saved evidence only. The trusted native service is
// separately composed on the existing backend; no credentials or activation here.
export function GET(request:Request){return createAdvertisingAccountingHttp({db:getD1().withSession("first-primary")}).ownerGet(request);}
export function POST(request:Request){return createAdvertisingAccountingHttp({db:getD1().withSession("first-primary")}).ownerPost(request);}
