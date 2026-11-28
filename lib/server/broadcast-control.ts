import {
  createDisabledStreamLiveInput,
  createDisabledStreamLiveOutput,
  deleteStreamLiveOutput,
  getStreamLiveInput,
  getStreamLiveInputLifecycle,
  listStreamLiveOutputs,
  setStreamLiveInputEnabled,
  setStreamLiveOutputEnabled,
} from "./cloudflare-stream";

export type BroadcastProvider = {
  createInput: typeof createDisabledStreamLiveInput;
  createOutput: typeof createDisabledStreamLiveOutput;
  setInput: typeof setStreamLiveInputEnabled;
  setOutput: typeof setStreamLiveOutputEnabled;
  deleteOutput: typeof deleteStreamLiveOutput;
  getInput: typeof getStreamLiveInput;
  getLifecycle: typeof getStreamLiveInputLifecycle;
  listOutputs: typeof listStreamLiveOutputs;
};

const cloudflare: BroadcastProvider = {
  createInput: createDisabledStreamLiveInput,
  createOutput: createDisabledStreamLiveOutput,
  setInput: setStreamLiveInputEnabled,
  setOutput: setStreamLiveOutputEnabled,
  deleteOutput: deleteStreamLiveOutput,
  getInput: getStreamLiveInput,
  getLifecycle: getStreamLiveInputLifecycle,
  listOutputs: listStreamLiveOutputs,
};

type ProvisionHooks = {
  inputCreated: (uid: string, ingest: { url?: string; streamKey?: string }) => Promise<void>;
  outputCreated: (destinationId: string, uid: string) => Promise<void>;
};

export async function provisionBroadcast(
  title: string,
  operationKey: string,
  destinations: Array<{ id: string; url: string; streamKey: string }>,
  hooks: ProvisionHooks,
  provider: BroadcastProvider = cloudflare,
) {
  const input = await provider.createInput(title, operationKey);
  if (
    !/^[a-f0-9]{32}$/i.test(input.uid) ||
    input.enabled !== false ||
    !input.rtmps?.url ||
    !input.rtmps.streamKey
  ) {
    throw new Error("BROADCAST_INPUT_INVALID");
  }
  await hooks.inputCreated(input.uid, input.rtmps);
  const outputs: Array<{ destinationId: string; uid: string }> = [];
  try {
    const verifiedInput = await provider.getInput(input.uid);
    if (verifiedInput.enabled !== false) throw new Error("BROADCAST_INPUT_NOT_VERIFIED_DISABLED");
    for (const destination of destinations) {
      const output = await provider.createOutput(input.uid, destination.url, destination.streamKey);
      if (!/^[a-zA-Z0-9_-]{8,32}$/.test(output.uid) || output.enabled !== false) {
        throw new Error("BROADCAST_OUTPUT_INVALID");
      }
      outputs.push({ destinationId: destination.id, uid: output.uid });
      await hooks.outputCreated(destination.id, output.uid);
      const verified = await provider.listOutputs(input.uid);
      if (!verified.some((item) => item.uid === output.uid && item.enabled === false))
        throw new Error("BROADCAST_OUTPUT_NOT_VERIFIED_DISABLED");
    }
    return { inputUid: input.uid, outputs };
  } catch (reason) {
    const cleanup = await Promise.allSettled([
      ...outputs.map(async (output) => {
        await provider.setOutput(input.uid, output.uid, false);
        await provider.deleteOutput(input.uid, output.uid);
      }),
      provider.setInput(input.uid, false),
    ]);
    if (cleanup.some((outcome) => outcome.status === "rejected")) {
      throw new Error("BROADCAST_ROLLBACK_INCOMPLETE");
    }
    throw reason;
  }
}

export async function startBroadcast(
  inputUid: string,
  outputUids: string[],
  provider: BroadcastProvider = cloudflare,
) {
  const attempted: string[] = [];
  try {
    for (const uid of outputUids) {
      attempted.push(uid);
      await provider.setOutput(inputUid, uid, true);
    }
    await provider.setInput(inputUid, true);
  } catch (reason) {
    const rollback = await Promise.allSettled([
      ...attempted.map((uid) => provider.setOutput(inputUid, uid, false)),
      provider.setInput(inputUid, false),
    ]);
    if (rollback.some((outcome) => outcome.status === "rejected")) {
      throw new Error("BROADCAST_ROLLBACK_INCOMPLETE");
    }
    throw reason;
  }
}

export async function stopAndVerifyBroadcast(
  inputUid: string,
  outputUids: string[],
  provider: BroadcastProvider = cloudflare,
) {
  const existing = await provider.listOutputs(inputUid);
  const existingIds = new Set(existing.map((output) => output.uid));
  const disable = await Promise.allSettled([
    ...outputUids
      .filter((uid) => existingIds.has(uid))
      .map((uid) => provider.setOutput(inputUid, uid, false)),
    provider.setInput(inputUid, false),
  ]);
  if (disable.some((outcome) => outcome.status === "rejected"))
    throw new Error("BROADCAST_STOP_INCOMPLETE");
  const [input, outputs, lifecycle] = await Promise.all([
    provider.getInput(inputUid),
    provider.listOutputs(inputUid),
    provider.getLifecycle(inputUid),
  ]);
  const selected = new Set(outputUids);
  if (
    input.enabled !== false ||
    lifecycle.live !== false ||
    outputs.some((output) => selected.has(output.uid) && output.enabled !== false)
  ) {
    throw new Error("BROADCAST_STOP_NOT_VERIFIED");
  }
}
