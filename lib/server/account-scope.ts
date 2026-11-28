import { accountSubjectScope } from "../domain/account-scope";
export const accountRequestScope = accountSubjectScope;
export async function accountScopeMatches(request: Request, accountUserId: string) {
  return request.headers.get("x-tngo-account-scope") === (await accountRequestScope(accountUserId));
}
