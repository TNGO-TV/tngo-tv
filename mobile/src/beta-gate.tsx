import React, { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Modal, View } from "react-native";
import { NativeAccess } from "./native-access.ts";
import { SafeAreaView } from "react-native-safe-area-context";
import { Action, Copy, Mark } from "./foundations.tsx";
import { colors } from "./theme.ts";
import { createTransport } from "./transport.ts";
import { usePublicResource } from "./public-resource.ts";
import { parseBetaAccess, invitationWebURL } from "./beta.ts";
import { TEST_SITE } from "./runtime.ts";

export function BetaGate({
  api,
  signedIn,
  signIn,
  children,
  authScreen = false,
}: {
  api: ReturnType<typeof createTransport>;
  signedIn: boolean;
  signIn: () => void;
  children: React.ReactNode;
  authScreen?: boolean;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request("/api/beta/access", parseBetaAccess, {
          signal,
          auth: "optional",
        }),
      [api],
    ),
  );
  const allowed =
    authScreen ||
    !!(resource.data && (!resource.data.gate || resource.data.accepted));
  const denied =
    !authScreen && !!(resource.data?.gate && !resource.data.accepted);
  const [retained, setRetained] = useState(false);
  // Preserve local editors while a prior grant is revalidated. Never mount on
  // missing/failed initial authorization; explicit server denial discards them.
  if (allowed && !retained) setRetained(true);
  else if (denied && retained) setRetained(false);
  const mounted = allowed || (retained && !denied);
  return (
    <>
      {!allowed && (
        <SafeAreaView
          testID="beta-access-screen"
          style={{ flex: 1, backgroundColor: colors.deep }}
        >
          <View style={{ padding: 20, gap: 20, alignItems: "center" }}>
            <Mark />
            <Action
              label="Request access"
              onPress={() =>
                void Linking.openURL(`${TEST_SITE}/request-access`)
              }
            />
            {!signedIn && <Action label="Sign in" secondary onPress={signIn} />}
            {signedIn && (
              <Action label="Check access" secondary onPress={resource.retry} />
            )}
          </View>
        </SafeAreaView>
      )}
      {mounted && (
        <NativeAccess.Provider value={allowed}>
          <View
            testID="beta-protected-content"
            style={{ flex: 1, display: allowed ? "flex" : "none" }}
            accessibilityElementsHidden={!allowed}
            importantForAccessibility={allowed ? "auto" : "no-hide-descendants"}
          >
            {children}
          </View>
        </NativeAccess.Provider>
      )}
    </>
  );
}

export function InviteLinks({ children }: { children: React.ReactNode }) {
  const [invitation, setInvitation] = useState<string | null>(null);
  useEffect(() => {
    let alive = true,
      epoch = 0;
    let active =
      AppState.currentState == null || AppState.currentState === "active";
    const initialEpoch = epoch;
    const receive = (url: string | null) => {
      if (alive && active && url) setInvitation(invitationWebURL(url));
    };
    void Linking.getInitialURL()
      .then((url) => {
        if (epoch === initialEpoch) receive(url);
      })
      .catch(() => {});
    const link = Linking.addEventListener("url", ({ url }) => receive(url));
    const state = AppState.addEventListener("change", (value) => {
      active = value === "active";
      if (!active) {
        epoch++;
        setInvitation(null);
      }
    });
    return () => {
      alive = false;
      link.remove();
      state.remove();
    };
  }, []);
  return (
    <>
      {children}
      <Modal
        visible={!!invitation}
        transparent
        onRequestClose={() => setInvitation(null)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 20,
            backgroundColor: colors.deep,
          }}
          testID="beta-invitation-screen"
        >
          <View style={{ gap: 20, alignItems: "center" }}>
            <Mark />
            <Copy kind="h2">Join TNGO</Copy>
            <Action
              label="Continue on web"
              onPress={() => {
                const url = invitation;
                setInvitation(null);
                if (url) void Linking.openURL(url).catch(() => {});
              }}
            />
            <Action
              label="Close"
              secondary
              onPress={() => setInvitation(null)}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}
