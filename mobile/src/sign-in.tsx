import { useState } from "react";
import { Button, Text, TextInput, View } from "react-native";
import { useAuth, useSignIn, useSignUp } from "@clerk/expo";
import { captureAppEvent } from "./analytics.ts";
import { styles } from "./theme.ts";

/** Email code sign-in for the test site. The address is not sent to analytics. */
export function TestSignIn({ onDone }: { onDone: () => void }) {
  const { isSignedIn } = useAuth();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");

  if (isSignedIn) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Signed in</Text>
        <Button title="Continue" onPress={onDone} />
      </View>
    );
  }

  async function sendCode() {
    setMessage("");
    const address = email.trim();
    if (creating) {
      const created = await signUp.create({ emailAddress: address });
      if (created.error) {
        setMessage("Could not start the account. Check the email and try again.");
        return;
      }
      const sentCode = await signUp.verifications.sendEmailCode();
      if (sentCode.error) {
        setMessage("Could not send a code. Try again.");
        return;
      }
    } else {
      const sentCode = await signIn.emailCode.sendCode({ emailAddress: address });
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
      const verified = await signUp.verifications.verifyEmailCode({ code: code.trim() });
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
      setMessage("This account needs another step that this test build does not handle yet.");
      return;
    }
    const finished = await signIn.finalize();
    if (finished.error) {
      setMessage("Sign-in did not finish. Request a new code.");
      return;
    }
    onDone();
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{creating ? "Create a test account" : "Sign in"}</Text>
      <Text style={styles.text}>This build uses the tngotv.com test site. It cannot charge a card.</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="Email"
        placeholderTextColor="#707A72"
        style={styles.input}
        accessibilityLabel="Email"
      />
      {sent && (
        <TextInput
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          placeholder="Email code"
          placeholderTextColor="#707A72"
          style={styles.input}
          accessibilityLabel="Email code"
        />
      )}
      <Button title={sent ? "Enter code" : "Email me a code"} onPress={sent ? confirmCode : sendCode} />
      <Button title={creating ? "I already have an account" : "Create an account"} onPress={() => { setCreating(!creating); setSent(false); setCode(""); }} />
      {message ? <Text accessibilityRole="alert" style={styles.text}>{message}</Text> : null}
    </View>
  );
}
