import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useAuth, useSignIn, useSignUp } from "@clerk/expo";
import { captureAppEvent } from "./analytics.ts";
import { Action, Copy } from "./foundations.tsx";
import { colors, styles } from "./theme.ts";

/** Email code sign-in for the test site. The address is not sent to analytics. */
export function TestSignIn({ onDone }: { onDone: () => void }) {
  const { isSignedIn } = useAuth();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (isSignedIn) {
    return (
      <View style={styles.card}>
        <Copy kind="h3">Signed in</Copy>
        <Action label="Continue" onPress={onDone} />
      </View>
    );
  }

  async function sendCode() {
    setMessage("");
    const address = email.trim();
    if (creating) {
      const created = await signUp.create({ emailAddress: address });
      if (created.error) {
        setMessage(
          "Could not start the account. Check the email and try again.",
        );
        return;
      }
      const sentCode = await signUp.verifications.sendEmailCode();
      if (sentCode.error) {
        setMessage("Could not send a code. Try again.");
        return;
      }
    } else {
      const sentCode = await signIn.emailCode.sendCode({
        emailAddress: address,
      });
      if (sentCode.error) {
        setMessage("Could not send a code. Check the email and try again.");
        return;
      }
    }
    setSent(true);
    setMessage("Check your email for the code.");
  }

  async function confirmCode() {
    setMessage("");
    if (creating) {
      const verified = await signUp.verifications.verifyEmailCode({
        code: code.trim(),
      });
      if (verified.error) {
        setMessage("That code was not accepted.");
        return;
      }
      const finished = await signUp.finalize();
      if (finished.error || signUp.status !== "complete") {
        setMessage("That code did not finish the account. Request a new one.");
        return;
      }
      captureAppEvent("sign_up_completed", {});
      onDone();
      return;
    }
    const verified = await signIn.emailCode.verifyCode({ code: code.trim() });
    if (verified.error) {
      setMessage("That code was not accepted.");
      return;
    }
    if (signIn.status !== "complete") {
      setMessage("Finish signing in on tngotv.com.");
      return;
    }
    const finished = await signIn.finalize();
    if (finished.error) {
      setMessage("Sign-in did not finish. Request a new code.");
      return;
    }
    onDone();
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      await (sent ? confirmCode() : sendCode());
    } catch {
      setMessage("Sign-in is unavailable. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Copy kind="h3">{creating ? "Create an account" : "Sign in"}</Copy>
      <TextInput
        editable={!busy && !sent}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="Email"
        placeholderTextColor={colors.muted}
        style={styles.input}
        accessibilityLabel="Email"
      />
      {sent && (
        <TextInput
          editable={!busy}
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          placeholder="Email code"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Email code"
        />
      )}
      <Action
        label={sent ? "Enter code" : "Email me a code"}
        disabled={busy}
        onPress={() => void submit()}
      />
      <Action
        secondary
        disabled={busy}
        label={creating ? "I already have an account" : "Create an account"}
        onPress={() => {
          setCreating(!creating);
          setSent(false);
          setCode("");
        }}
      />
      {message ? (
        <Text accessibilityRole="alert" style={styles.text}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}
