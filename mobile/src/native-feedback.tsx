import React, { useContext, useState, useRef, useEffect } from "react";
import { Modal, Platform, ScrollView, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { Action, Copy } from "./foundations.tsx";
import { colors } from "./theme.ts";
import { NativeAccess } from "./native-access.ts";
import {
  SocialInput,
  SocialStatus,
  useSocialMutation,
} from "./social-screens.tsx";
import { AppError } from "./contracts.ts";
import { TEST_SITE } from "./runtime.ts";
import { socialCreated, type SocialApi } from "./social-data.ts";
type Screenshot = { uri: string; mime: string; bytes: Uint8Array };
export function feedbackImage(bytes: Uint8Array, mime: string) {
  const png =
    bytes.length >= 24 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
  const jpeg =
    bytes.length >= 4 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255;
  const webp =
    bytes.length >= 20 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (
    bytes.length > 5 * 1024 * 1024 ||
    !(
      (png && mime === "image/png") ||
      (jpeg && mime === "image/jpeg") ||
      (webp && mime === "image/webp")
    )
  )
    throw new AppError("INVALID_RESPONSE");
}
export function FeedbackButton({
  api,
  path,
  width,
}: {
  api: SocialApi;
  path: string;
  width: number;
}) {
  const access = useContext(NativeAccess);
  const [epoch, setEpoch] = useState(0);
  const mutation = useSocialMutation(epoch);
  const session = useRef(0),
    alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [visible, setVisible] = useState(false),
    [message, setMessage] = useState(""),
    [screenshot, setScreenshot] = useState<Screenshot>(),
    [picking, setPicking] = useState(false),
    [error, setError] = useState<unknown>(),
    [received, setReceived] = useState(false);
  const close = () => {
    session.current++;
    mutation.cancel();
    setEpoch((value) => value + 1);
    setPicking(false);
    setVisible(false);
    setMessage("");
    setScreenshot(undefined);
    setError(undefined);
    setReceived(false);
    mutation.reset();
  };
  const pick = async () => {
    if (mutation.blocked || picking) return;
    const currentSession = session.current;
    setPicking(true);
    setError(undefined);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        exif: false,
        quality: 1,
      });
      if (
        result.canceled ||
        !alive.current ||
        currentSession !== session.current
      )
        return;
      const asset = result.assets[0];
      if ((asset.fileSize ?? 0) > 5 * 1024 * 1024)
        throw new AppError("INVALID_RESPONSE");
      const bytes =
        Platform.OS === "web"
          ? new Uint8Array(await (await fetch(asset.uri)).arrayBuffer())
          : await new File(asset.uri).bytes();
      const mime =
        asset.mimeType ??
        (asset.uri.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
      feedbackImage(bytes, mime);
      if (alive.current && currentSession === session.current)
        setScreenshot({ uri: asset.uri, mime, bytes });
    } catch (reason) {
      if (alive.current && currentSession === session.current)
        setError(
          reason instanceof AppError ? reason : new AppError("UNAVAILABLE"),
        );
    } finally {
      if (alive.current && currentSession === session.current)
        setPicking(false);
    }
  };
  const send = () =>
    void mutation.run(async (signal) => {
      const body = new FormData();
      body.append("message", message.trim());
      body.append("url", TEST_SITE + path);
      body.append("width", String(Math.round(width)));
      if (screenshot) {
        feedbackImage(screenshot.bytes, screenshot.mime);
        const extension =
          screenshot.mime === "image/png"
            ? "png"
            : screenshot.mime === "image/webp"
              ? "webp"
              : "jpg";
        if (Platform.OS === "web")
          body.append(
            "screenshot",
            new Blob([new Uint8Array(screenshot.bytes).buffer], {
              type: screenshot.mime,
            }),
            `screenshot.${extension}`,
          );
        else
          body.append("screenshot", {
            uri: screenshot.uri,
            name: `screenshot.${extension}`,
            type: screenshot.mime,
          } as unknown as Blob);
      }
      await api.request("/api/beta/feedback", socialCreated, {
        body,
        idempotencyKey: randomUUID(),
        signal,
      });
      if (!signal.aborted) {
        setReceived(true);
        setMessage("");
        setScreenshot(undefined);
      }
    });
  return (
    <>
      <Action
        label="Feedback"
        testID="feedback-button"
        raised
        small
        disabled={!access}
        onPress={() => setVisible(true)}
      />
      <Modal visible={visible && access} transparent onRequestClose={close}>
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: `${colors.deep}99`,
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: "90%", backgroundColor: colors.panel }}
            contentContainerStyle={{ padding: 20, gap: 20 }}
          >
            <Copy kind="h2">Feedback</Copy>
            {received ? (
              <View testID="feedback-received" accessibilityLiveRegion="polite">
                <Copy>Feedback received</Copy>
              </View>
            ) : (
              <>
                <SocialInput
                  label="Message"
                  testID="feedback-message"
                  value={message}
                  onChange={setMessage}
                  multiline
                  maxLength={5000}
                  disabled={mutation.blocked}
                />
                {screenshot ? (
                  <>
                    <Copy kind="small">Screenshot attached</Copy>
                    <Action
                      label="Remove screenshot"
                      secondary
                      small
                      disabled={mutation.blocked}
                      onPress={() => setScreenshot(undefined)}
                    />
                  </>
                ) : (
                  <Action
                    label="Add screenshot"
                    secondary
                    small
                    disabled={mutation.blocked || picking}
                    onPress={() => void pick()}
                  />
                )}{" "}
                {!!(error || mutation.error) && (
                  <SocialStatus
                    resource={{
                      error: error ?? mutation.error,
                      retry: () => {
                        setError(undefined);
                        mutation.reset();
                      },
                    }}
                  />
                )}
                <Action
                  label="Send feedback"
                  testID="feedback-send"
                  disabled={!message.trim() || mutation.blocked || picking}
                  onPress={send}
                />
              </>
            )}
            <Action label="Close" secondary onPress={close} />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
