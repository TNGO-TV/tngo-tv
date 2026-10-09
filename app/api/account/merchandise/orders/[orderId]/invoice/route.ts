import {merchandiseRequest} from "../../../../../../../lib/server/merchandise-http";
import {createMerchandiseCustomerRoutes} from "../../../../../../../lib/server/merchandise-customer-routes";
const routes=createMerchandiseCustomerRoutes(merchandiseRequest).invoice;
export const POST=routes.POST;
