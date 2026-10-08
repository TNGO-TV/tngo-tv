import { getD1 } from "../../../../db";
import { createAdvertisingAccountingHttp } from "../../../../lib/server/advertising-accounting-http";
export function GET(request:Request){return createAdvertisingAccountingHttp({db:getD1().withSession("first-primary")}).sponsorGet(request);}
