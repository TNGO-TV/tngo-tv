/** UI request lifetime/concurrency only. Server authorization remains mandatory. */
export function createNativeMutationControl(permitted: boolean) {
  const controller = new AbortController();
  if (!permitted) controller.abort();
  let busy = false;
  return {
    controller,
    acquire() {
      if (busy || controller.signal.aborted) return false;
      busy = true;
      return true;
    },
    release() {
      busy = false;
    },
    cancel() {
      controller.abort();
    },
  };
}
