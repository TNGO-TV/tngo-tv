import { useRef, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Action, Copy } from "./foundations.tsx";
import { useTriggerAuth } from "./trigger-auth.tsx";
import { SITE } from "./runtime.ts";

export function UnavailableSignIn() {
  return (
    <View style={{ padding: 20, gap: 24 }} testID="sign-in-screen">
      <Copy kind="h2">Sign in</Copy>
      <Copy>Sign-in is unavailable right now. Update the app and try again.</Copy>
      <Action
        label="Open account on website"
        onPress={() => void Linking.openURL(`${SITE}/account`)}
      />
    </View>
  );
}
export function TriggerSignIn({ onDone }: { onDone: () => void }) {
  const { signIn, signUp, isLoaded } = useTriggerAuth();
  const [signup, setSignup] = useState(false);
  const [commsTermsAccepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  async function submit() {
    if (pending.current || !isLoaded || (signup && commsTermsAccepted !== true)) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const completed = signup ? await signUp({ commsTermsAccepted }) : await signIn();
      if (completed) onDone();
    } catch {
      setMessage("Sign-in could not be completed. Try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <View
      style={{ padding: 20, gap: 24 }}
      testID={signup ? "sign-up-consent-screen" : "sign-in-screen"}
    >
      <Copy kind="h2">{signup ? "Create account" : "Sign in"}</Copy>
      {signup && (
        <>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: commsTermsAccepted, disabled: busy }}
            accessibilityLabel="Accept Terms of Use and Email/Phone Updates, News & Security Checks"
            disabled={busy}
            onPress={() => setAccepted(!commsTermsAccepted)}
            style={{ padding: 16, minHeight: 48 }}
          >
            <Copy>
              {commsTermsAccepted ? "☑" : "☐"} I accept the Terms of Use and agree to Email/Phone
              Updates, News &amp; Security Checks.
            </Copy>
          </Pressable>
          <Action
            label="Read Terms of Use"
            secondary
            onPress={() => void Linking.openURL(`${SITE}/legal/terms`)}
          />
        </>
      )}
      <Action
        label={signup ? "Continue to sign up" : "Continue to sign in"}
        disabled={busy || !isLoaded || (signup && !commsTermsAccepted)}
        onPress={() => void submit()}
      />
      <Action
        label={signup ? "Back to sign in" : "Create account"}
        secondary
        disabled={busy}
        onPress={() => {
          setSignup(!signup);
          setAccepted(false);
          setMessage("");
        }}
      />
      {!!message && (
        <View accessibilityRole="alert">
          <Copy>{message}</Copy>
        </View>
      )}
    </View>
  );
}
