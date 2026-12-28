import React from "react";
import { View } from "react-native";
import { Copy } from "./foundations.tsx";

/** The same promises as the website's security page
 * (app/social/encryption-explainer.tsx). Change them together. */
const PARTS = [
  [
    "Only you and the people you write to",
    "A message is locked on your device before it leaves, and opens only on the devices of the people in the chat. TNGO passes it on without being able to read it. That goes for direct chats and groups alike, and there is no setting that turns it off.",
  ],
  [
    "Ready for quantum computers",
    "Someone could save locked messages today and wait for a quantum computer to open them. So every key and every signature in TNGO chat is of a kind made to withstand that. A device that can't do this isn't let into a chat, and nothing falls back to something weaker. When a better standard arrives, existing chats can move to it.",
  ],
  [
    "Keys that keep changing",
    "Every message has its own key, which is wiped after use, and each chat's keys are renewed as you go. If a device is ever compromised, earlier messages can't be opened with the keys on it, and once the keys are renewed neither can later ones. Someone who leaves a group can't read what comes after, and someone who joins can't read what came before.",
  ],
  [
    "Your history stays with you",
    "Your messages are kept on your own devices, not in a TNGO account. On this phone they are sealed with a key from the phone's own secure storage. We delete each locked message once every device has received it, or after 14 days. Our host can restore its storage for up to 30 days, so a copy may remain there that long, still locked. A new device starts empty. When you sign out, the app deletes this account’s chat key before removing its local history. If cleanup stops after key deletion, the encrypted file may remain but this phone can no longer open it.",
  ],
  [
    "Be sure who you're talking to",
    "In a chat, open Details and compare the safety code with the other person, face to face or on a call. If someone you compared with starts using a new device, TNGO tells you and holds your messages until you say it's fine.",
  ],
  [
    "Messages that disappear",
    "Choose 24 hours or 7 days. The timer starts when you tap Send. Messages can expire before delivery. Chat removes expired messages and previews when it checks them. Offline devices may keep copies longer. The timer can’t erase screenshots or backups.",
  ],
  [
    "What TNGO can see",
    "Who is in a chat, the name of a group, which devices take part, and when messages are sent. Small messages all look the same size. If you report a message, that one message and your note are sent to TNGO. If you turn on alerts in the app, Apple or Google learns that you have a new message, but not who wrote it or what it says. Anyone signed in can join an event room, so treat rooms, Flares and Stories as public.",
  ],
  [
    "For the curious",
    "TNGO chat uses OpenMLS, an open source version of the internet standard Messaging Layer Security (RFC 9420), with ML-KEM-768 and X25519 for keys, ML-DSA-44 for signatures and ChaCha20-Poly1305 for messages.",
  ],
];

export function SecurityExplainerScreen() {
  return (
    <View testID="messaging-security" style={{ gap: 20 }}>
      <Copy kind="h3">How your messages stay private</Copy>
      {PARTS.map(([heading, body]) => (
        <View key={heading} style={{ gap: 6 }}>
          <Copy kind="title">{heading}</Copy>
          <Copy>{body}</Copy>
        </View>
      ))}
    </View>
  );
}
