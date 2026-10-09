import {merchandiseRequest} from "../../../../../lib/server/merchandise-http";
import {createMerchandiseCustomerRoutes} from "../../../../../lib/server/merchandise-customer-routes";
const routes=createMerchandiseCustomerRoutes(merchandiseRequest).orders;
export const POST=routes.POST;
export const GET=routes.GET;
