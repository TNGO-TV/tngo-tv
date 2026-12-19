import React from "react";
import { View } from "react-native";
import { Copy } from "./foundations.tsx";
import { useThemeColors } from "./theme.ts";

/** No general shop handoff: its catalogue includes regulated products. */
export function StoreScreen() {
  const colors = useThemeColors();
  return (
    <View testID="store-screen" style={{ padding: 20, gap: 20, backgroundColor: colors.page }}>
      <Copy kind="label" style={{ color: colors.olive }}>
        TNGO merchandise
      </Copy>
      <Copy kind="h1">Store</Copy>
      <View
        style={{
          height: 180,
          backgroundColor: colors.raised,
          borderTopWidth: 1,
          borderBottomWidth: 1,
          borderColor: colors.border,
        }}
      />
      <Copy kind="h3">No merchandise available yet</Copy>
      <Copy muted>
        Published TNGO apparel and everyday merchandise will appear here when available.
      </Copy>
    </View>
  );
}
