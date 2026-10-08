import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { createAdvertisingAccountingHttp } from "../../../../lib/server/advertising-accounting-http";
function service() {
  const token=env.TNGO_ODOO_COMMERCE_TOKEN;
  const queueEnabled=/^[a-f0-9]{64}$/.test(token??"")
    &&token!==env.TNGO_ODOO_CRM_TOKEN&&token!==env.TNGO_ODOO_CATALOG_TOKEN;
  return createAdvertisingAccountingHttp({db:getD1().withSession("first-primary"),queueEnabled});
}
export function GET(request:Request){return service().ownerGet(request);}
export function POST(request:Request){return service().ownerPost(request);}
