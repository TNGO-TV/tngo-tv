const pending = new WeakMap<HTMLDialogElement, Promise<void>>();

/** The entry component upgrades its server dialog to a modal, then removes it on confirmation. */
export function waitForAgeDialog(dialog: HTMLDialogElement): Promise<void> {
  const existing = pending.get(dialog);
  if (existing) return existing;
  const closed = new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (dialog.open && dialog.isConnected) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    if (dialog.parentNode) observer.observe(dialog.parentNode, { childList: true });
  });
  pending.set(dialog, closed);
  return closed;
}
