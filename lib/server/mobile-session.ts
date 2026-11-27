import { getCustomerContext } from "./customer-context";

export async function readMobileSession(_request: Request): Promise<{ signedIn: boolean }> {
  return { signedIn: Boolean(getCustomerContext()?.user) };
}
