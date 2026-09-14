import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppState,
  Button,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  NavigationContainer,
  useIsFocused,
  DarkTheme,
} from "@react-navigation/native";
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useNetworkState } from "expo-network";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { captionAt } from "./captions";
import { fixtureAccounts, fixtureAPI } from "./fixtures";
import { AppError, errorMessage } from "./contracts";
import type { Account, Course, Film, Lesson, MobileAPI } from "./contracts";
type Routes = {
  Catalogue: undefined;
  Watch: { id: string };
  Library: undefined;
  Lesson: { courseId: string; lessonId: string };
  Account: undefined;
};
const Stack = createNativeStackNavigator<Routes>();
const Session = createContext<{
  api: MobileAPI;
  account: Account | null;
  setAccount: (account: Account | null) => void;
  connected: boolean;
} | null>(null);
function useSession() {
  const session = useContext(Session);
  if (!session) throw Error("Session missing");
  return session;
}
function Frame({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { connected } = useSession();
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.label}>
        FIXTURE PREVIEW · NO LIVE ACCOUNT OR CONTENT
      </Text>
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      {!connected && (
        <Text accessibilityRole="alert" style={styles.notice}>
          Offline. Reconnect and use Retry. Changes are not queued.
        </Text>
      )}
      {children}
    </ScrollView>
  );
}
function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <View>
      <Text accessibilityRole="alert" style={styles.text}>
        {error instanceof AppError
          ? errorMessage[error.code]
          : "Unable to load. Please try again."}
      </Text>
      <Button title="Retry" onPress={retry} />
    </View>
  );
}
function useLoad<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{ value?: T; error?: unknown }>({});
  const [attempt, retry] = useState(0);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    const controller = new AbortController();
    let current = true;
    setState({});
    load(controller.signal)
      .then((value) => {
        if (current) setState({ value });
      })
      .catch((error) => {
        if (current) setState({ error });
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [load, attempt, focused]);
  return { ...state, retry: () => retry((value) => value + 1) };
}
function Catalogue({
  navigation,
}: NativeStackScreenProps<Routes, "Catalogue">) {
  const { api } = useSession();
  const load = useMemo(
    () => (signal: AbortSignal) => api.catalogue(signal),
    [api],
  );
  const data = useLoad<Film[]>(load);
  return (
    <Frame title="Watch and learn">
      <Button
        title="My library"
        onPress={() => navigation.navigate("Library")}
      />
      <Button title="Account" onPress={() => navigation.navigate("Account")} />
      {data.error ? (
        <Failure error={data.error} retry={data.retry} />
      ) : !data.value ? (
        <Text style={styles.text}>Loading catalogue…</Text>
      ) : (
        data.value.map((film) => (
          <View style={styles.card} key={film.id}>
            <Text style={styles.title}>{film.title}</Text>
            <Text style={styles.text}>{film.description}</Text>
            <Button
              title="Watch test clip"
              onPress={() => navigation.navigate("Watch", { id: film.id })}
            />
          </View>
        ))
      )}
    </Frame>
  );
}
function Watch({ route }: NativeStackScreenProps<Routes, "Watch">) {
  if (route.params.id !== "system-test")
    return (
      <Frame title="Film unavailable">
        <Text style={styles.text}>
          This film is not in the fixture catalogue.
        </Text>
      </Frame>
    );
  return <FixturePlayer />;
}
function FixturePlayer() {
  const { connected } = useSession();
  const focused = useIsFocused();
  const [captions, setCaptions] = useState(true);
  const [retry, setRetry] = useState(0);
  const player = useVideoPlayer(
    { assetId: require("../assets/system-test.mp4"), useCaching: false },
    (p) => {
      p.timeUpdateEventInterval = 0.25;
      p.staysActiveInBackground = false;
    },
  );
  const { status } = useEvent(player, "statusChange", {
    status: player.status,
  });
  const timing = useEvent(player, "timeUpdate");
  const currentTime = timing?.currentTime ?? 0;
  useEffect(() => {
    if (!focused || !connected) player.pause();
  }, [focused, connected, player]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") player.pause();
    });
    return () => listener.remove();
  }, [player]);
  useEffect(() => {
    if (retry > 0)
      void player
        .replaceAsync({
          assetId: require("../assets/system-test.mp4"),
          useCaching: false,
        })
        .catch(() => {});
  }, [retry, player]);
  return (
    <Frame title="Player connection check">
      <Text style={styles.text}>
        Synthetic bundled media for development only. No offline video feature.
      </Text>
      <VideoView
        style={styles.video}
        player={player}
        nativeControls
        fullscreenOptions={{ enable: true }}
        allowsPictureInPicture={false}
        accessibilityLabel="Synthetic test video player"
      />
      {captions && <Text style={styles.caption}>{captionAt(currentTime)}</Text>}
      <Button
        title={
          captions ? "Hide English test captions" : "Show English test captions"
        }
        onPress={() => setCaptions(!captions)}
      />
      <Text style={styles.text}>
        Test captions use the existing system-test VTT. In this fixture, inline
        captions are outside native fullscreen. Real films require reviewed
        embedded subtitle tracks.
      </Text>
      {status === "error" && (
        <Failure
          error={new AppError("UNAVAILABLE")}
          retry={() => setRetry((value) => value + 1)}
        />
      )}
      <Button
        title="Restart test clip"
        disabled={!connected}
        onPress={() => {
          player.currentTime = 0;
          player.play();
        }}
      />
    </Frame>
  );
}
function Library({ navigation }: NativeStackScreenProps<Routes, "Library">) {
  const { api } = useSession();
  const load = useMemo(
    () => (signal: AbortSignal) => api.library(signal),
    [api],
  );
  const data = useLoad<Course[]>(load);
  return (
    <Frame title="My library">
      {data.error ? (
        <Failure error={data.error} retry={data.retry} />
      ) : !data.value ? (
        <Text style={styles.text}>Loading library…</Text>
      ) : data.value.length === 0 ? (
        <Text style={styles.text}>
          No fixture courses belong to this account.
        </Text>
      ) : (
        data.value.map((course) => (
          <View style={styles.card} key={course.id}>
            <Text style={styles.title}>{course.title}</Text>
            <Text style={styles.text}>
              {course.percent}% complete · percentage only, no timecode resume
            </Text>
            <Button
              title="Open demo lesson"
              onPress={() =>
                navigation.navigate("Lesson", {
                  courseId: course.id,
                  lessonId: course.lessonId,
                })
              }
            />
          </View>
        ))
      )}
    </Frame>
  );
}
function LessonScreen({ route }: NativeStackScreenProps<Routes, "Lesson">) {
  const { api } = useSession();
  const { courseId, lessonId } = route.params;
  const load = useMemo(
    () => (signal: AbortSignal) => api.lesson(courseId, lessonId, signal),
    [api, courseId, lessonId],
  );
  const data = useLoad<Lesson>(load);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <Frame title="Demo lesson">
      {data.error ? (
        <Failure error={data.error} retry={data.retry} />
      ) : !data.value ? (
        <Text style={styles.text}>Loading lesson…</Text>
      ) : (
        <>
          <Text style={styles.title}>{data.value.title}</Text>
          <Text style={styles.text}>{data.value.body}</Text>
          <Button
            title={pending ? "Saving…" : "Mark demo lesson complete"}
            disabled={pending}
            onPress={async () => {
              setPending(true);
              try {
                await api.progress(courseId, 100);
                if (mounted.current)
                  setMessage(
                    "100% complete in this demo session. No timecode is saved.",
                  );
              } catch (error) {
                if (mounted.current)
                  setMessage(
                    error instanceof AppError
                      ? errorMessage[error.code]
                      : "Save failed. Try again.",
                  );
              } finally {
                if (mounted.current) setPending(false);
              }
            }}
          />
          <Text accessibilityLiveRegion="polite" style={styles.text}>
            {message}
          </Text>
        </>
      )}
    </Frame>
  );
}
function AccountScreen() {
  const { account, setAccount } = useSession();
  return (
    <Frame title="Account">
      <Text style={styles.text}>
        {account?.displayName ?? "Signed out of the demo"}
      </Text>
      <Text style={styles.text}>
        Real sign-in and account deletion are not connected in this preview.
        Switching demo accounts clears navigation, player and session data.
      </Text>
      {fixtureAccounts
        .filter((candidate) => candidate.id !== account?.id)
        .map((candidate) => (
          <Button
            key={candidate.id}
            title={`Use ${candidate.displayName}`}
            onPress={() => setAccount(candidate)}
          />
        ))}
      {account && (
        <Button title="Sign out of demo" onPress={() => setAccount(null)} />
      )}
    </Frame>
  );
}
export default function App() {
  const [account, setAccount] = useState<Account | null>(fixtureAccounts[0]);
  const network = useNetworkState();
  const connected =
    network.isConnected !== false && network.isInternetReachable !== false;
  const connection = useRef(connected);
  connection.current = connected;
  const api = useMemo(
    () => fixtureAPI(account, () => connection.current),
    [account],
  );
  return (
    <SafeAreaProvider>
      <Session.Provider value={{ api, account, setAccount, connected }}>
        <NavigationContainer
          key={account?.id ?? "signed-out"}
          linking={{
            prefixes: ["tngo-preview://"],
            config: {
              screens: {
                Catalogue: "catalogue",
                Watch: "watch/:id",
                Library: "library",
                Lesson: "lesson/:courseId/:lessonId",
                Account: "account",
              },
            },
          }}
          theme={DarkTheme}
        >
          <Stack.Navigator>
            <Stack.Screen name="Catalogue" component={Catalogue} />
            <Stack.Screen name="Watch" component={Watch} />
            <Stack.Screen name="Library" component={Library} />
            <Stack.Screen name="Lesson" component={LessonScreen} />
            <Stack.Screen name="Account" component={AccountScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </Session.Provider>
    </SafeAreaProvider>
  );
}
const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, paddingBottom: 48 },
  heading: { color: "#fff", fontSize: 30, fontWeight: "700" },
  label: { color: "#ffd77a", fontSize: 14 },
  text: { color: "#eee", fontSize: 18, lineHeight: 28 },
  title: { color: "#fff", fontSize: 23, fontWeight: "600" },
  card: { padding: 16, gap: 12, backgroundColor: "#202425", borderRadius: 10 },
  notice: { color: "#ffd77a", fontSize: 18 },
  video: { width: "100%", aspectRatio: 16 / 9 },
  caption: {
    backgroundColor: "#000",
    color: "#fff",
    fontSize: 18,
    padding: 10,
  },
});
