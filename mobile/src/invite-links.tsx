import React, { useEffect, useState } from "react";
import { AppState, Linking, Modal, View } from "react-native";
import { Action, Copy, Mark } from "./foundations.tsx";
import { ThemeModeContext, colors } from "./theme.ts";
import { invitationWebURL } from "./invite-url.ts";

/** Opens an invitation link on tngo.tv. There is no access gate (owner, 27 Oct). */
export function InviteLinks({ children }: { children: React.ReactNode }) {
  const [invitation, setInvitation] = useState<string | null>(null);
  useEffect(() => {
    let alive = true,
      epoch = 0;
    let active = AppState.currentState == null || AppState.currentState === "active";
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
      <Modal visible={!!invitation} transparent onRequestClose={() => setInvitation(null)}>
        <ThemeModeContext.Provider value="dark">
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              padding: 20,
              backgroundColor: colors.deep,
            }}
            testID="invitation-invitation-screen"
          >
            <View style={{ gap: 20, alignItems: "center" }}>
              <Mark />
              <Copy kind="h2" mode="dark">
                Join TNGO
              </Copy>
              <Action
                label="Continue on web"
                mode="dark"
                onPress={() => {
                  const url = invitation;
                  setInvitation(null);
                  if (url) void Linking.openURL(url).catch(() => {});
                }}
              />
              <Action label="Close" secondary mode="dark" onPress={() => setInvitation(null)} />
            </View>
          </View>
        </ThemeModeContext.Provider>
      </Modal>
    </>
  );
}
