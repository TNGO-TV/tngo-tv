import {merchandiseRequest} from "../../../../../lib/server/merchandise-http";
import {createMerchandiseCustomerRoutes} from "../../../../../lib/server/merchandise-customer-routes";
const routes=createMerchandiseCustomerRoutes(merchandiseRequest).cart;
export const GET=routes.GET;
export const PUT=routes.PUT;
