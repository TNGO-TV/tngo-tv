import React from "react";
import { View } from "react-native";
import { Copy, palette, type Mode } from "./foundations.tsx";
import { TngoIcon } from "./icons/tngo-icons.tsx";

export function SecurityExplainerScreen({ mode = "light" }: { mode?: Mode }) {
  const surface = palette[mode];
  const paragraphs = [
    [
      "Today",
      "Existing direct messages use the current server service. They are not end-to-end encrypted or zero-access: the service can read stored message content. This Feed update does not change sending, receiving, or message history.",
    ],
    [
      "Reports and metadata",
      "Reporting a message lets moderators review that message and your report. Account and conversation information, message times, and ordinary request metadata also reach the service. Public Event discussions, Flares, Stories, and their reports are not private messages.",
    ],
    [
      "Device keys: planned, not active",
      "The encryption work is not merged and does not protect existing messages. The planned iOS setup uses device-local Keychain ThisDeviceOnly items, with cloud backup and sync excluded for those items. Android would use Keystore-backed protection where verified; hardware backing is not guaranteed on every device. Keychain storage does not mean X25519 runs inside the Secure Enclave. These storage requirements, protocol integration, identity checks, and group member removal still need device verification. No independent audit guarantee is made.",
    ],
    [
      "Delivery and timers: planned, not active",
      "The planned short-lived relay would keep encrypted payloads outside D1, remove them from the live delivery queue immediately after a valid recipient delivery acknowledgment, and expire undelivered payloads within 14 days. Queue removal is not verified physical erasure of all cloud copies. Current read receipts do not delete server history. Disappearing-message timers and encrypted local history are not verified features. Relay removal would not erase a recipient's saved copy or a message shared in a report.",
    ],
  ];
  return (
    <View testID="messaging-security" style={{ gap: 24, backgroundColor: surface.page }}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <TngoIcon name="e2ee-lock" color={mode === "light" ? "#4B5700" : "#C6D92C"} />
        <Copy kind="h2" style={{ color: surface.text, flex: 1 }}>
          Privacy explained
        </Copy>
      </View>
      {paragraphs.map(([heading, body], index) => (
        <View key={heading} style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            {index === 3 && <TngoIcon name="disappearing-timer" color={surface.text} />}
            <Copy kind="title" style={{ color: surface.text, flex: 1 }}>
              {heading}
            </Copy>
          </View>
          <Copy style={{ color: surface.text }}>{body}</Copy>
        </View>
      ))}
    </View>
  );
}
