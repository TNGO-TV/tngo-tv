import {createMerchandisePaymentHttp} from "../../../../../../../lib/server/merchandise-payment-http";
const handle=createMerchandisePaymentHttp();
export async function POST(request:Request,context:{params:Promise<{orderId:string}>}){return handle(request,(await context.params).orderId);}
