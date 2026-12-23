import { requireNativeModule } from "expo-modules-core";

/** The encryption core, built from crypto/chat-core: state in, state out. */
const core = requireNativeModule<{ exchange(input: Uint8Array): Promise<Uint8Array> }>(
  "TngoChatCore",
);
export const exchange = (input: Uint8Array) => core.exchange(input);
