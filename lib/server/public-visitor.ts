import { PAYWALL_ENFORCED } from "../domain/access";
import { getAccess } from "./access";

export async function visitorViewRequired() {
  return PAYWALL_ENFORCED && (await getAccess()).level === "visitor";
}
