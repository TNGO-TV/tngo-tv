/**
 * Pure read-acknowledgement guard for native Messages (03/M12):
 * A conversation must NEVER clear local unread state while covered by another
 * screen, obscured by a sheet/modal, backgrounded, or after an account switch.
 */
export function shouldAcknowledgeChatRead({
  isFocused,
  appState,
  modalOpen,
  chatId,
  activeAccountId,
  loadedAccountId,
}: {
  isFocused: boolean;
  appState: string | null | undefined;
  modalOpen: boolean;
  chatId: string | null | undefined;
  activeAccountId: string | null | undefined;
  loadedAccountId: string | null | undefined;
}): boolean {
  if (!isFocused) return false;
  if (appState !== "active") return false;
  if (modalOpen) return false;
  if (!chatId) return false;
  if (!activeAccountId || activeAccountId !== loadedAccountId) return false;
  return true;
}
