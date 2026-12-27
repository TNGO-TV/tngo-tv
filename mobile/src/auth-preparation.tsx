import { AuthRequest, CodeChallengeMethod, Prompt, ResponseType } from "expo-auth-session";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { clearAccountChat } from "./chat-session.ts";
import { eventPacketStore } from "./event-packet-storage.ts";
import { TRIGGER_REDIRECT_URI, triggerScopes } from "./trigger-config.ts";
import type { TriggerDependencies } from "./trigger-session.ts";

export const TRIGGER_SESSION_KEY = "tngo.trigger.session.v1";
export const TRIGGER_LOGOUT_DECISION_KEY = "tngo.trigger.logout.pending.v1";
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
let cryptoReady: Promise<void> | undefined;
async function prepareCrypto() {
  if (Platform.OS !== "ios" && Platform.OS !== "android")
    throw new Error("Native sign-in required.");
  // Hermes has no full WebCrypto. Use the established native implementation for jose.
  await (cryptoReady ??= import("react-native-quick-crypto").then(({ install }) => {
    install();
  }));
}
export function nativeTriggerDependencies(): TriggerDependencies {
  return {
    send: async (input, init) => {
      await prepareCrypto();
      return fetch(input, init);
    },
    read: () => SecureStore.getItemAsync(TRIGGER_SESSION_KEY, options),
    write: (value) => SecureStore.setItemAsync(TRIGGER_SESSION_KEY, value, options),
    readLogoutDecision: async () =>
      (await SecureStore.getItemAsync(TRIGGER_LOGOUT_DECISION_KEY, options)) === "1",
    writeLogoutDecision: async (pending) => {
      if (pending) {
        await SecureStore.setItemAsync(TRIGGER_LOGOUT_DECISION_KEY, "1", options);
        return;
      }
      const existing = await SecureStore.getItemAsync(TRIGGER_LOGOUT_DECISION_KEY, options).catch(
        () => null,
      );
      if (existing === "1") {
        await SecureStore.deleteItemAsync(TRIGGER_LOGOUT_DECISION_KEY, options);
      }
    },
    wipe: async () => {
      // Remove the previous provider's known token cache on explicit sign-out as well.
      const result = await Promise.allSettled(
        [TRIGGER_SESSION_KEY, "__clerk_client_jwt"].map((key) =>
          SecureStore.deleteItemAsync(key, options),
        ),
      );
      if (result.some((item) => item.status === "rejected"))
        throw new Error("Token cleanup incomplete.");
    },
    clearAccount: async (id) => {
      const results = await Promise.allSettled([clearAccountChat(id), eventPacketStore.clear()]);
      if (results.some((result) => result.status === "rejected"))
        throw new Error("Account cleanup incomplete.");
    },
    authorize: async (config, discovery, signup) => {
      await prepareCrypto();
      const nonce = Array.from(Crypto.getRandomBytes(32), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      const state = Array.from(Crypto.getRandomBytes(32), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      const request = new AuthRequest({
        state,
        clientId: config.clientId,
        redirectUri: TRIGGER_REDIRECT_URI,
        responseType: ResponseType.Code,
        // "create" opens the registration page itself; "login" would show a new member a sign-in form.
        // Expo's list has no name for this OpenID Connect value.
        prompt: signup ? ("create" as Prompt) : Prompt.Login,
        usePKCE: true,
        codeChallengeMethod: CodeChallengeMethod.S256,
        scopes: triggerScopes(config),
        extraParams: {
          nonce,
          ...(signup ? { screen_hint: "signup", commsTermsAccepted: "true" } : {}),
        },
      });
      await request.makeAuthUrlAsync(discovery);
      const result = await request.promptAsync(discovery, { preferEphemeralSession: true });
      if (result.type === "cancel" || result.type === "dismiss") return null;
      if (result.type !== "success" || !request.codeVerifier)
        throw new Error("Sign-in was not completed.");
      return { url: result.url, state: request.state, nonce, codeVerifier: request.codeVerifier };
    },
  };
}
WebBrowser.maybeCompleteAuthSession();
