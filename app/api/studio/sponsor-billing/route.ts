import { createSponsorBillingHttp } from "../../../../lib/server/sponsor-billing-http";
const handlers = createSponsorBillingHttp("owner");
export const GET = handlers.GET;
export const POST = handlers.POST;
