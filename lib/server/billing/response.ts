export const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
export type BillingRequest = {
  db: D1DatabaseSession;
  request: Request;
  scope: string;
  owner: boolean;
  instructor: boolean;
  mutation: boolean;
  user: { accountUserId: string; email: string };
  input: Record<string, unknown>;
};
