import {merchandiseRequest} from "../../../../../../lib/server/merchandise-http";
import {createMerchandiseCustomerRoutes} from "../../../../../../lib/server/merchandise-customer-routes";
const routes=createMerchandiseCustomerRoutes(merchandiseRequest).order;
export const GET=routes.GET;
export const POST=routes.POST;
