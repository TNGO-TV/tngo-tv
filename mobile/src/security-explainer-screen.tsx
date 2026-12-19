import React from "react";
import { View } from "react-native";
import { Copy as BaseCopy, palette } from "./foundations.tsx";
import { privateMessaging } from "./e2ee-crypto.ts";

function Copy(props: React.ComponentProps<typeof BaseCopy>) {
  return <BaseCopy {...props} style={{ color: palette.light.text, ...props.style }} />;
}

export function SecurityExplainerScreen() {
  return (
    <View style={{ gap: 16 }} testID="messaging-security">
      <Copy kind="h2" mode="light">
        Private messaging
      </Copy>
      <Copy mode="light">{privateMessaging.reason}</Copy>
      <Copy mode="light">
        Direct messages and private squads cannot send, receive, or display message history in this
        version. There is no plaintext fallback.
      </Copy>
      <Copy mode="light">
        Earlier messages were stored on the server without end-to-end encryption. This update does
        not encrypt or delete those records.
      </Copy>
      <Copy mode="light">
        Device key custody, encrypted local history, member removal, disappearing messages, and
        delivery deletion are not available yet. No hardware-backed key or independent audit
        guarantee is made.
      </Copy>
      <Copy mode="light">
        Public Event discussions, Flares, and Stories are not private messages. Their content and
        reports can be read by the service. Private-message reporting is unavailable; no message
        content is submitted from this screen.
      </Copy>
      <Copy mode="light">
        Account information and ordinary request metadata still reach the service. This is not an
        anonymity feature.
      </Copy>
    </View>
  );
}
