import { TngoE2eeLockIcon, TngoDisappearingTimerIcon } from "../../components/icons/tngo-icons";

/** Explains TNGO's live opt-in zero-access E2EE messaging, device keys, and relay guarantees. */
export function EncryptionExplainer() {
  return (
    <section
      className="sx-panel"
      aria-labelledby="social-security-heading"
      style={{ padding: 24, maxWidth: 800, marginInline: "auto" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <TngoE2eeLockIcon color="#111315" />
        <h1 id="social-security-heading">Zero-Access Encryption Explained</h1>
      </div>
      <h2>End-to-End Encrypted Messaging</h2>
      <p>
        TNGO encrypted 1-to-1 direct messages and Squad/Team group chats encrypt message payloads on
        your device using audited <code>@noble/curves</code> (X25519 key agreement) and{" "}
        <code>@noble/ciphers</code> (XChaCha20-Poly1305 authenticated encryption), with Sender Keys
        for squad groups that automatically rotate whenever a member is removed. TNGO servers never
        receive your plaintext or private keys.
      </p>
      <h2>Device-Only Keys &amp; Local History</h2>
      <p>
        Your encryption keys are generated on your device and stored locally in iOS Keychain (
        <code>ThisDeviceOnly</code>, excluded from iCloud sync/backup) or Android Keystore-backed
        storage. Your encrypted message history stays on your device — not in TNGO&apos;s cloud
        database. Deleting your account wipes your local device keys and encrypted history.
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <TngoDisappearingTimerIcon color="#111315" />
        <h2>Zero Server Chat History &amp; 14-Day Offline Relay</h2>
      </div>
      <p>
        Encrypted envelopes are queued in an isolated per-device Durable Object relay (strictly
        outside D1 so database backups and Time Travel never store chat ciphertext) for up to 14
        days so offline devices reliably receive messages when they reconnect. The instant the
        recipient device decrypts and acknowledges delivery, the encrypted envelope is hard-deleted
        from the relay; undelivered envelopes are purged automatically by scheduled alarm after 14
        days. Disappearing timers let you clear local copies on a schedule; note that clearing a
        relay or timer cannot revoke a copy a recipient manually screenshots or includes in a
        moderation report.
      </p>
      <h2>Reports, Public Rooms &amp; Metadata</h2>
      <p>
        Public Event Match Rooms, Flares, and Stories are public content and are not end-to-end
        encrypted. Account identities, device public keys, group membership lists, and delivery
        timestamps are required to route encrypted envelopes. If you explicitly report a message,
        the reported content you submit is sent to TNGO moderation for review.
      </p>
    </section>
  );
}
