/** UI request lifetime/concurrency only. Server authorization remains mandatory. */
export function createNativeMutationControl(permitted: boolean) {
  let controller = new AbortController();
  let active = permitted,
    busy = false;
  if (!permitted) controller.abort();
  return {
    get controller() {
      return controller;
    },
    activate() {
      active = permitted;
    },
    acquire() {
      if (!active || busy) return false;
      controller = new AbortController();
      busy = true;
      return true;
    },
    release(signal?: AbortSignal) {
      if (!signal || signal === controller.signal) busy = false;
    },
    cancel() {
      active = false;
      controller.abort();
      busy = false;
    },
  };
}
