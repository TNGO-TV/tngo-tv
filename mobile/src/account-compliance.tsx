import React, { useEffect, useState } from "react";
import { Modal, ScrollView, TextInput, View } from "react-native";
import { Action, Copy, palette, type Mode } from "./foundations.tsx";
import { eventPacketStore } from "./event-packet-storage.ts";

export const accountPolicyLinks = [
  ["Privacy", "/legal/privacy"],
  ["Terms", "/legal/terms"],
  ["Community", "/legal/community"],
  // The privacy policy covers safeguards; there is no verified standalone security page.
  ["Security and data handling", "/legal/privacy"],
] as const;
export type DeletionResult = { deleted: boolean; pending: boolean; purgeAfter: string };
export function parseDeletionResult(value: unknown): DeletionResult {
  if (!value || typeof value !== "object") throw new Error("Deletion result not verified");
  const v = value as Record<string, unknown>;
  if (
    typeof v.deleted !== "boolean" ||
    (v.pending !== undefined && typeof v.pending !== "boolean") ||
    typeof v.purgeAfter !== "string" ||
    !Number.isFinite(Date.parse(v.purgeAfter)) ||
    (v.deleted && v.pending) ||
    (!v.deleted && v.pending !== true)
  )
    throw new Error("Deletion result not verified");
  return { deleted: v.deleted, pending: v.pending === true, purgeAfter: v.purgeAfter };
}
export type AccountDeletionCapability = {
  /** Adapter for POST /api/account/delete with { confirm: "DELETE" }, the current
   * server-authenticated account scope, origin protection and verified JSON response.
   * Do not provide until the mobile transport/server boundary supports this route. */
  requestDeletion: () => Promise<unknown>;
  /** Owning lane wipes keys/caches scoped to this account, not a later signed-in account; rejection is visible. */
  clearLocalData: () => Promise<void>;
};
export function createAccountDeletionFlow(
  capability: AccountDeletionCapability,
  signOut: () => Promise<void>,
  clearEvents = () => eventPacketStore.clear(),
) {
  let phase: "idle" | "confirm" | "busy" | "pending" | "cleanup" | "done" = "idle";
  let verified = false,
    revision = 0;
  const cleanup = async (current: number) => {
    phase = "busy";
    // Attempt every cleanup, including sign-out, even if one storage operation fails.
    const results = await Promise.allSettled([
      Promise.resolve().then(clearEvents),
      Promise.resolve().then(() => capability.clearLocalData()),
    ]);
    if (current !== revision) return;
    try {
      await signOut();
    } catch {
      results.push({ status: "rejected", reason: "sign-out" });
    }
    if (current !== revision) return;
    if (results.some((result) => result.status === "rejected")) {
      phase = "cleanup";
      throw new Error("Local cleanup incomplete");
    }
    phase = "done";
  };
  return {
    phase: () => phase,
    invalidate() {
      revision++;
      verified = false;
      phase = "idle";
    },
    begin() {
      if (phase === "idle") phase = "confirm";
    },
    cancel() {
      if (phase === "confirm") phase = "idle";
    },
    async confirm(text: string) {
      if (phase !== "confirm" || text !== "DELETE") return;
      phase = "busy";
      const current = revision;
      let result: DeletionResult;
      try {
        result = parseDeletionResult(await capability.requestDeletion());
      } catch (error) {
        if (current !== revision) return;
        phase = "idle";
        throw error;
      }
      if (current !== revision) return;
      if (!result.deleted) {
        phase = "pending";
        return result;
      }
      verified = true;
      await cleanup(current);
      return result;
    },
    async retryCleanup() {
      if (phase === "cleanup" && verified) await cleanup(revision);
    },
  };
}
export type AccountComplianceSectionProps = {
  /** Pass the shell's resolved light/dark mode, matching its surrounding theme context. */
  appearance: Mode;
  deletion?: AccountDeletionCapability;
  signOut: () => Promise<void>;
  openLink: (href: string) => void;
};
export function AccountComplianceSection({
  appearance,
  deletion,
  signOut,
  openLink,
}: AccountComplianceSectionProps) {
  const surface = palette[appearance];
  // Parent must remount this section when the signed-in account changes.
  const [flow] = useState(() =>
    deletion ? createAccountDeletionFlow(deletion, signOut) : undefined,
  );
  useEffect(() => () => flow?.invalidate(), [flow]);
  const [phase, setPhase] = useState(flow?.phase() ?? "idle"),
    [confirmation, setConfirmation] = useState("");
  const [notice, setNotice] = useState("");
  const perform = async (retry = false) => {
    if (!flow) return;
    setNotice("");
    const operation = retry ? flow.retryCleanup() : flow.confirm(confirmation);
    setPhase(flow.phase());
    try {
      const result = await operation;
      if (result?.pending)
        setNotice(
          "Your request is pending. Account deletion has not been confirmed. Contact support if it remains pending.",
        );
      else if (flow.phase() === "done")
        setNotice(
          "Account deletion confirmed. Local data was cleared and you were signed out. Retained server data follows the Privacy policy.",
        );
    } catch {
      setNotice(
        flow.phase() === "cleanup"
          ? "Account deletion was confirmed, but some local cleanup or sign-out failed. Retry cleanup on this device."
          : "Account deletion could not be confirmed. No local data was cleared. Try again or use your account on the website.",
      );
    } finally {
      setPhase(flow.phase());
      setConfirmation("");
    }
  };
  return (
    <View
      testID="account-compliance"
      style={{ padding: 20, gap: 16, backgroundColor: surface.page }}
    >
      <Copy kind="h2" mode={appearance}>
        Account and privacy
      </Copy>
      <Copy mode={appearance}>TNGO is for adults aged 18 and over.</Copy>
      {accountPolicyLinks.map(([label, href]) => (
        <Action
          key={label}
          label={label}
          mode={appearance}
          secondary
          onPress={() => openLink(href)}
        />
      ))}
      {!flow ? (
        <>
          <Copy mode={appearance}>
            Account deletion is not available in this build. Open your account on the website to
            request deletion.
          </Copy>
          <Action
            label="Open account on website"
            mode={appearance}
            onPress={() => openLink("/account")}
          />
        </>
      ) : (
        <>
          {phase === "idle" && (
            <Action
              label="Delete account"
              mode={appearance}
              secondary
              onPress={() => {
                flow.begin();
                setPhase(flow.phase());
                setNotice("");
              }}
            />
          )}
          {phase === "confirm" && (
            <Modal
              visible
              transparent
              animationType="fade"
              onRequestClose={() => {
                flow.cancel();
                setPhase(flow.phase());
                setConfirmation("");
              }}
            >
              <View
                style={{
                  flex: 1,
                  justifyContent: "center",
                  padding: 20,
                  backgroundColor: "rgba(0,0,0,0.6)",
                }}
              >
                <ScrollView
                  style={{
                    maxHeight: "90%",
                    backgroundColor: surface.page,
                    borderRadius: 16,
                  }}
                  contentContainerStyle={{ padding: 20, gap: 16 }}
                  accessibilityViewIsModal
                >
                  <Copy mode={appearance}>Delete your account?</Copy>
                  <Copy mode={appearance}>
                    This removes your account access. The server schedules retained data for later
                    deletion under the Privacy policy. After confirmation, this device’s saved
                    events, account caches and keys will be cleared and you will be signed out. This
                    cannot be undone.
                  </Copy>
                  <Copy mode={appearance}>Type DELETE to confirm.</Copy>
                  <TextInput
                    accessibilityLabel="Type DELETE to confirm account deletion"
                    value={confirmation}
                    onChangeText={setConfirmation}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    style={{
                      color: surface.text,
                      backgroundColor: surface.panel,
                      borderColor: surface.text,
                      borderWidth: 1,
                      minHeight: 48,
                      padding: 12,
                    }}
                  />
                  <Action
                    label="Permanently delete account"
                    mode={appearance}
                    disabled={confirmation !== "DELETE"}
                    onPress={() => void perform()}
                  />
                  <Action
                    label="Cancel"
                    mode={appearance}
                    secondary
                    onPress={() => {
                      flow.cancel();
                      setPhase(flow.phase());
                      setConfirmation("");
                    }}
                  />
                </ScrollView>
              </View>
            </Modal>
          )}
          {phase === "busy" && <Copy mode={appearance}>Processing your request…</Copy>}
          {phase === "pending" && (
            <Action
              label="Open account on website"
              mode={appearance}
              onPress={() => openLink("/account")}
            />
          )}
          {phase === "cleanup" && (
            <Action
              label="Retry local cleanup and sign out"
              mode={appearance}
              onPress={() => void perform(true)}
            />
          )}
        </>
      )}
      {!!notice && (
        <View accessibilityLiveRegion="polite">
          <Copy mode={appearance}>{notice}</Copy>
        </View>
      )}
    </View>
  );
}
