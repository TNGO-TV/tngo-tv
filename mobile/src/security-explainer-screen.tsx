import React from "react";
import { View } from "react-native";
import { Copy, palette, type Mode } from "./foundations.tsx";
import { TngoIcon } from "./icons/tngo-icons.tsx";

export function SecurityExplainerScreen({ mode = "light" }: { mode?: Mode }) {
  const surface = palette[mode];
  const paragraphs = [
    [
      "End-to-End Encrypted Messaging",
      "TNGO encrypted 1-to-1 DMs and Squad/Team group chats encrypt payloads on your device with @noble/curves (X25519) and @noble/ciphers (XChaCha20-Poly1305), using Sender Keys that rotate automatically when a member leaves or is removed. TNGO servers never see your plaintext or private keys.",
    ],
    [
      "Device-Only Keys & Local History",
      "Encryption keys are generated on your device and protected by iOS Keychain (ThisDeviceOnly, excluded from cloud sync) or Android Keystore-backed storage. Encrypted chat history lives on your device, not in TNGO's database, and is wiped when you delete your account.",
    ],
    [
      "Zero Server Chat History & Offline Delivery",
      "Encrypted envelopes queue in an isolated per-device Durable Object relay (never written to D1 or Time Travel) for up to 14 days so offline phones receive messages when they reconnect. The instant the recipient acknowledges delivery, the ciphertext is hard-deleted from the relay; undelivered envelopes auto-purge via scheduled alarm after 14 days.",
    ],
    [
      "Disappearing Timers, Public Rooms & Reports",
      "Disappearing-message timers remove local copies on schedule, though no app can prevent a recipient from saving a screenshot. Public Event Match Rooms, Flares, and Stories are public. Account IDs, public keys, group memberships, and delivery timestamps route messages, and any message you explicitly report is shared with moderation.",
    ],
  ];
  return (
    <View testID="messaging-security" style={{ gap: 24, backgroundColor: surface.page }}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <TngoIcon name="e2ee-lock" color={mode === "light" ? "#4B5700" : "#C6D92C"} />
        <Copy kind="h2" style={{ color: surface.text, flex: 1 }}>
          Zero-Access Encryption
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
