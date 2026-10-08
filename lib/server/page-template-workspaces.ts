import type { CustomerUser } from "../auth/customer";
import { pageTemplateWorkspaces } from "../domain/page-templates";
import { brandStudioAccessForEmail } from "./brand-studio";
import { academyStudioAccessForIdentity } from "./academy-studio";

/** Identity must come from requireCustomerUser, never request fields or query parameters. */
export async function getPageTemplateWorkspaces(user: Pick<CustomerUser, "email" | "accountUserId">) {
  const [brand, academy] = await Promise.all([
    brandStudioAccessForEmail(user.email, user.accountUserId),
    academyStudioAccessForIdentity(user.email, user.accountUserId),
  ]);
  return pageTemplateWorkspaces({ brand, academy });
}
