import {
  createMuxApi,
  muxCredentials,
  MUX_ID,
  MUX_MAX_SIMULCAST_TARGETS,
  MUX_RTMPS_INGEST_URL,
  type MuxLiveStatus,
} from "./mux-api";

/**
 * Live broadcasts run on Mux. One Mux live stream per broadcast event takes the encoder's RTMPS
 * feed, records it to a signed asset and simulcasts to the selected destinations. Mux only accepts
 * simulcast targets while a live stream is not active, so targets are attached during prepare
 * while the stream is disabled, and they forward exactly while the stream is enabled and live.
 */
export type BroadcastInput = { id: string; status: MuxLiveStatus; targets: string[] };
export type BroadcastProvider = {
  /** Creates the live stream; returns its id and the encoder's stream key. */
  createInput(operationKey: string): Promise<{ id: string; status: MuxLiveStatus; streamKey: string }>;
  getInput(id: string): Promise<BroadcastInput>;
  setInputEnabled(id: string, enabled: boolean): Promise<void>;
  addTarget(inputId: string, url: string, streamKey: string, passthrough: string): Promise<string>;
  removeTarget(inputId: string, targetId: string): Promise<void>;
  /** Live streams this TNGO allocation created, found by the operation key passed at creation. */
  findInputs(operationKey: string): Promise<string[]>;
};

export const validBroadcastId = (value: unknown): value is string =>
  typeof value === "string" && MUX_ID.test(value);

export function muxBroadcastProvider(api = createMuxApi(muxCredentials())): BroadcastProvider {
  const passthrough = (operationKey: string) => `tngo-broadcast:${operationKey}`;
  return {
    async createInput(operationKey) {
      const stream = await api.createLiveStream(passthrough(operationKey));
      if (!stream.stream_key) throw new Error("BROADCAST_INPUT_INVALID");
      return { id: stream.id, status: stream.status, streamKey: stream.stream_key };
    },
    async getInput(id) {
      const stream = await api.getLiveStream(id);
      return {
        id: stream.id,
        status: stream.status,
        targets: (stream.simulcast_targets ?? []).map((target) => target.id),
      };
    },
    setInputEnabled: (id, enabled) => api.setLiveStreamEnabled(id, enabled),
    async addTarget(inputId, url, streamKey, label) {
      return (await api.addSimulcastTarget(inputId, url, streamKey, label)).id;
    },
    removeTarget: (inputId, targetId) => api.removeSimulcastTarget(inputId, targetId),
    async findInputs(operationKey) {
      const wanted = passthrough(operationKey);
      return (await api.listLiveStreams())
        .filter((stream) => stream.passthrough === wanted)
        .map((stream) => stream.id);
    },
  };
}

type ProvisionHooks = {
  inputCreated: (id: string, ingest: { url: string; streamKey: string }) => Promise<void>;
  outputCreated: (destinationId: string, id: string) => Promise<void>;
};

/**
 * Creates a disabled live stream and attaches one simulcast target per destination. Every
 * provider id is handed to the hooks as soon as it exists so it can be stored before the next
 * provider call. On failure the targets are removed and the stream stays disabled; an incomplete
 * rollback is reported, never swallowed.
 */
export async function provisionBroadcast(
  operationKey: string,
  destinations: Array<{ id: string; url: string; streamKey: string }>,
  hooks: ProvisionHooks,
  provider: BroadcastProvider = muxBroadcastProvider(),
) {
  if (destinations.length > MUX_MAX_SIMULCAST_TARGETS) throw new Error("BROADCAST_TOO_MANY_TARGETS");
  const input = await provider.createInput(operationKey);
  if (!validBroadcastId(input.id) || !input.streamKey) throw new Error("BROADCAST_INPUT_INVALID");
  await hooks.inputCreated(input.id, { url: MUX_RTMPS_INGEST_URL, streamKey: input.streamKey });
  const outputs: Array<{ destinationId: string; uid: string }> = [];
  try {
    // Disabled until Start: an encoder that connects early cannot go live or simulcast.
    await provider.setInputEnabled(input.id, false);
    if ((await provider.getInput(input.id)).status !== "disabled")
      throw new Error("BROADCAST_INPUT_NOT_VERIFIED_DISABLED");
    for (const destination of destinations) {
      const target = await provider.addTarget(
        input.id,
        destination.url,
        destination.streamKey,
        `tngo-destination:${destination.id}`,
      );
      if (!validBroadcastId(target)) throw new Error("BROADCAST_OUTPUT_INVALID");
      outputs.push({ destinationId: destination.id, uid: target });
      await hooks.outputCreated(destination.id, target);
    }
    const verified = await provider.getInput(input.id);
    if (
      verified.status !== "disabled" ||
      outputs.some((output) => !verified.targets.includes(output.uid))
    )
      throw new Error("BROADCAST_OUTPUT_NOT_VERIFIED");
    return { inputUid: input.id, outputs };
  } catch (reason) {
    const cleanup = await Promise.allSettled([
      ...outputs.map((output) => provider.removeTarget(input.id, output.uid)),
      provider.setInputEnabled(input.id, false),
    ]);
    if (cleanup.some((outcome) => outcome.status === "rejected"))
      throw new Error("BROADCAST_ROLLBACK_INCOMPLETE");
    throw reason;
  }
}

/**
 * Enables the prepared live stream. Every expected simulcast target must still be attached
 * first; if enabling fails the stream is disabled again.
 */
export async function startBroadcast(
  inputId: string,
  targetIds: string[],
  provider: BroadcastProvider = muxBroadcastProvider(),
) {
  const input = await provider.getInput(inputId);
  if (input.status !== "disabled" || targetIds.some((id) => !input.targets.includes(id)))
    throw new Error("BROADCAST_NOT_PREPARED");
  try {
    await provider.setInputEnabled(inputId, true);
    if ((await provider.getInput(inputId)).status === "disabled")
      throw new Error("BROADCAST_START_NOT_VERIFIED");
  } catch (reason) {
    const rollback = await Promise.allSettled([provider.setInputEnabled(inputId, false)]);
    if (rollback.some((outcome) => outcome.status === "rejected"))
      throw new Error("BROADCAST_ROLLBACK_INCOMPLETE");
    throw reason;
  }
}

/**
 * Disables the live stream, which ends the broadcast and every simulcast with it, then verifies
 * from Mux that it is disabled.
 */
export async function stopAndVerifyBroadcast(
  inputId: string,
  provider: BroadcastProvider = muxBroadcastProvider(),
) {
  try {
    await provider.setInputEnabled(inputId, false);
  } catch {
    throw new Error("BROADCAST_STOP_INCOMPLETE");
  }
  const input = await provider.getInput(inputId);
  if (input.status !== "disabled") throw new Error("BROADCAST_STOP_NOT_VERIFIED");
}

/** Detaches one destination. Mux targets are removed while the stream is not live. */
export async function removeBroadcastTarget(
  inputId: string,
  targetId: string,
  provider: BroadcastProvider = muxBroadcastProvider(),
) {
  const input = await provider.getInput(inputId);
  if (!input.targets.includes(targetId)) return;
  if (input.status === "active") throw new Error("BROADCAST_TARGET_LIVE");
  await provider.removeTarget(inputId, targetId);
  if ((await provider.getInput(inputId)).targets.includes(targetId))
    throw new Error("BROADCAST_TARGET_REMOVE_NOT_VERIFIED");
}

/** Finds the live stream a lost allocation created; ambiguous evidence is an error. */
export async function recoverBroadcastInput(
  operationKey: string,
  provider: BroadcastProvider = muxBroadcastProvider(),
) {
  const matches = await provider.findInputs(operationKey);
  if (matches.length !== 1 || !validBroadcastId(matches[0]))
    throw new Error("BROADCAST_PROVIDER_ID_UNCERTAIN");
  return matches[0];
}
