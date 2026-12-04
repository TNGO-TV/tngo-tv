import { shopRoute } from "../../../../lib/server/shop-http";
type Context = { params: Promise<{ path: string[] }> };
const route = async (request: Request, context: Context) =>
  shopRoute(request, (await context.params).path);
export const GET = route;
export const POST = route;
export const PUT = route;
