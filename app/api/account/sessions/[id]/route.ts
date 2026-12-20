import { handleAccountSessions } from "../../../../../lib/server/trigger-account-sessions";
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleAccountSessions(request, id);
}
