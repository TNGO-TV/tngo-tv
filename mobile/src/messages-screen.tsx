import React from "react";
import { View } from "react-native";
import type { SocialApi } from "./social-data.ts";
import { SecurityExplainerScreen } from "./security-explainer-screen.tsx";

// Retain the navigation contract, but never fetch history or mount a composer.
export function MessagesScreen({
  width,
}: {
  api: SocialApi;
  width: number;
  peerId?: string;
  sharedFlareId?: string;
  open: (peer?: string, sharedFlareId?: string) => void;
  profile: (id: string) => void;
  flare: (id: string) => void;
}) {
  return (
    <View style={{ padding: 20, width: width + 40, backgroundColor: "#F5F6F1" }}>
      <SecurityExplainerScreen />
    </View>
  );
}
