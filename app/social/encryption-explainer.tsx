import { TngoE2eeLockIcon, TngoDisappearingTimerIcon } from "../../components/icons/tngo-icons";

/** Describes the current service separately from requirements for a future protocol. */
export function EncryptionExplainer() {
  return (
    <section
      className="sx-panel"
      aria-labelledby="social-security-heading"
      style={{ padding: 24, maxWidth: 800, marginInline: "auto" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <TngoE2eeLockIcon color="#4B5700" />
        <h1 id="social-security-heading">Privacy explained</h1>
      </div>
      <h2>Today</h2>
      <p>
        Existing direct messages use the current server service. They are not end-to-end encrypted
        or zero-access: the service can read stored message content. This Feed update does not
        change sending, receiving, or message history.
      </p>
      <h2>Reports and metadata</h2>
      <p>
        Reporting a message lets moderators review that message and your report. Account and
        conversation information, message times, and ordinary request metadata also reach the
        service. Public Event discussions, Flares, Stories, and their reports are not private
        messages.
      </p>
      <h2>Device keys: planned, not active</h2>
      <p>
        The encryption work is not merged and does not protect existing messages. The planned iOS
        setup uses device-local Keychain ThisDeviceOnly items, with cloud backup and sync excluded
        for those items. Android would use Keystore-backed protection where verified; hardware
        backing is not guaranteed on every device. Keychain storage does not mean X25519 runs inside
        the Secure Enclave. These storage requirements, protocol integration, identity checks, and
        group member removal still need device verification. No independent audit guarantee is made.
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <TngoDisappearingTimerIcon color="#4B5700" />
        <h2>Delivery and timers: planned, not active</h2>
      </div>
      <p>
        The planned short-lived relay would keep encrypted payloads outside D1, remove them from the
        live delivery queue immediately after a valid recipient delivery acknowledgment, and expire
        undelivered payloads within 14 days. Queue removal is not verified physical erasure of all
        cloud copies. Current read receipts do not delete server history. Disappearing-message
        timers and encrypted local history are not verified features. Relay removal would not erase
        a recipient’s saved copy or a message shared in a report.
      </p>
    </section>
  );
}
