import { TngoDisappearingTimerIcon, TngoE2eeLockIcon } from "../../components/icons/tngo-icons";

/** What Social chat protects, what it doesn't, and how. Every line is checked
 * against crypto/chat-core and lib/server/chat-log.ts: keep them in step. */
export function EncryptionExplainer() {
  return (
    <section
      className="sx-panel"
      aria-labelledby="social-security-heading"
      style={{ padding: 24, maxWidth: 800, marginInline: "auto" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <TngoE2eeLockIcon color="#111315" />
        <h1 id="social-security-heading">How your messages stay private</h1>
      </div>
      <h2>Only you and the people you write to</h2>
      <p>
        A message is locked on your device before it leaves, and opens only on the devices of the
        people in the chat. TNGO passes it on without being able to read it. That goes for direct
        chats and groups alike, and there is no setting that turns it off.
      </p>
      <h2>Ready for quantum computers</h2>
      <p>
        Someone could save locked messages today and wait for a quantum computer to open them. So
        every key and every signature in TNGO chat is of a kind made to withstand that. A device
        that can&apos;t do this isn&apos;t let into a chat, and nothing falls back to something
        weaker. When a better standard arrives, existing chats can move to it.
      </p>
      <h2>Keys that keep changing</h2>
      <p>
        Every message has its own key, which is wiped after use, and each chat&apos;s keys are
        renewed as you go. If a device is ever compromised, earlier messages can&apos;t be opened
        with the keys on it, and once the keys are renewed neither can later ones. Someone who
        leaves a group can&apos;t read what comes after, and someone who joins can&apos;t read what
        came before.
      </p>
      <h2>Your history stays with you</h2>
      <p>
        Your messages are kept on your own devices, not in a TNGO account. We delete each locked
        message once every device has received it, or after 14 days. Our host can restore its
        storage for up to 30 days, so a copy may remain there that long, still locked. A new device
        starts empty, and clearing your browser&apos;s data removes the messages saved there.
      </p>
      <h2>Be sure who you&apos;re talking to</h2>
      <p>
        In a chat, open Details and compare the safety code with the other person, face to face or
        on a call. If someone you compared with starts using a new device, TNGO tells you and holds
        your messages until you say it&apos;s fine.
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <TngoDisappearingTimerIcon color="#111315" />
        <h2>Messages that disappear</h2>
      </div>
      <p>
        You can have a message removed from every device after 24 hours or 7 days. Nothing can stop
        someone from taking a screenshot first.
      </p>
      <h2>What TNGO can see</h2>
      <p>
        Who is in a chat, the name of a group, which devices take part, and when messages are sent.
        Small messages all look the same size. If you report a message, that one message and your
        note are sent to TNGO. If you turn on alerts in the app, Apple or Google learns that you
        have a new message, but not who wrote it or what it says. Anyone signed in can join an event
        room, so treat rooms, Flares and Stories as public.
      </p>
      <h2>For the curious</h2>
      <p>
        TNGO chat uses OpenMLS, an open source version of the internet standard Messaging Layer
        Security (RFC 9420), with ML-KEM-768 and X25519 for keys, ML-DSA-44 for signatures and
        ChaCha20-Poly1305 for messages.
      </p>
    </section>
  );
}
