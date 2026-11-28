import { createCreatorSubscriptionHttp } from "../../../../lib/server/creator-subscription-http";
const handlers = createCreatorSubscriptionHttp();
export const GET = handlers.GET;
export const POST = handlers.POST;
