import { isHttpLoopback, withCustomerContext } from "./customer-context";

export function accountUnavailable() {
  return Response.json({ error: "ACCOUNT_TEMPORARILY_UNAVAILABLE", message: "Account services are temporarily unavailable." },
    { status: 503, headers: { "cache-control": "no-store" } });
}

export function handleCustomerAuthentication(request: Request, publicPage: boolean, next: () => Promise<Response>) {
  return withCustomerContext({ user: null }, async () => {
    if (!isHttpLoopback(request) && !publicPage) return accountUnavailable();
    return next();
  });
}
