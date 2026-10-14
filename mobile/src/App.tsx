import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, ScrollView, Share, Text, View } from "react-native";
import { NavigationContainer, DarkTheme } from "@react-navigation/native";
import { createNativeStackNavigator, type NativeStackScreenProps } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useNetworkState } from "expo-network";
import { useAuth } from "@clerk/expo";
import { PostHogSurveyProvider, type PostHog } from "posthog-react-native";
import { PreparedClerkProvider } from "./auth-preparation.tsx";
import { FixtureApp } from "./fixture-app.tsx";
import { createTransport } from "./transport.ts";
import { AppError, errorMessage } from "./contracts.ts";
import { parseBrand, parseBrands, parseFilm, parseManifest, type BrandCard, type BrandPage, type FilmPage, type FlareCard } from "./catalogue.ts";
import { appMode, TEST_SITE, testClerkKey } from "./runtime.ts";
import { captureAppEvent, flaresFlagEnabled, startAppAnalytics } from "./analytics.ts";
import { TestSignIn } from "./sign-in.tsx";
import { colors, styles } from "./theme.ts";

type Routes = {
  Home: undefined;
  Brand: { slug: string };
  Watch: { id: string };
  Flare: { brand: string; flare: FlareCard };
  Account: undefined;
};
const Stack = createNativeStackNavigator<Routes>();
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.page, card: colors.page, text: colors.text, primary: colors.accent } };

function useGate() {
  const [loaded, error] = useFonts({
    PlusJakarta: require("../assets/fonts/PlusJakartaSans-Regular.ttf"),
    PlusJakartaSemi: require("../assets/fonts/PlusJakartaSans-SemiBold.ttf"),
  });
  return loaded || Boolean(error);
}

export default function App() {
  const ready = useGate();
  if (!ready) return null;
  if (appMode() === "fixture") return <FixtureApp />;
  const clerkKey = testClerkKey();
  if (clerkKey) {
    return (
      <PreparedClerkProvider>
        <SignedTestApp />
      </PreparedClerkProvider>
    );
  }
  return <TestApp token={async () => null} signedIn={false} clerkReady={false} signOut={async () => {}} />;
}

function SignedTestApp() {
  const { getToken, isSignedIn, signOut } = useAuth();
  return (
    <TestApp
      clerkReady
      signedIn={Boolean(isSignedIn)}
      token={() => getToken()}
      signOut={() => signOut()}
    />
  );
}

function TestApp({
  token,
  signedIn,
  clerkReady,
  signOut,
}: {
  token: () => Promise<string | null>;
  signedIn: boolean;
  clerkReady: boolean;
  signOut: () => Promise<void>;
}) {
  const network = useNetworkState();
  const connected = network.isConnected !== false && network.isInternetReachable !== false;
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const api = useMemo(() => createTransport(TEST_SITE, () => tokenRef.current()), []);
  const [analytics, setAnalytics] = useState<PostHog | null>(null);
  useEffect(() => {
    let alive = true;
    void startAppAnalytics(TEST_SITE).then((started) => {
      if (alive) setAnalytics(started);
    });
    return () => { alive = false; };
  }, []);
  const navigation = (
      <NavigationContainer theme={theme}>
        <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.page }, headerTintColor: colors.text, headerTitleStyle: { fontFamily: "PlusJakartaSemi" } }}>
          <Stack.Screen name="Home" options={{ title: "Brands" }}>{(props) => <Home {...props} api={api} connected={connected} />}</Stack.Screen>
          <Stack.Screen name="Brand" options={{ title: "Brand" }}>{(props) => <Brand {...props} api={api} connected={connected} analytics={analytics} />}</Stack.Screen>
          <Stack.Screen name="Watch" options={{ title: "Film" }}>{(props) => <Watch {...props} api={api} connected={connected} />}</Stack.Screen>
          <Stack.Screen name="Flare" options={{ title: "Flare" }} component={FlareScreen} />
          <Stack.Screen name="Account" options={{ title: "Account" }}>{(props) => <Account {...props} signedIn={signedIn} clerkReady={clerkReady} signOut={signOut} />}</Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
  );
  return (
    <SafeAreaProvider>
      {analytics ? <PostHogSurveyProvider client={analytics}>{navigation}</PostHogSurveyProvider> : navigation}
    </SafeAreaProvider>
  );
}

type Api = ReturnType<typeof createTransport>;

function Mark() {
  return <Image source={require("../assets/icon.png")} style={styles.mark} accessibilityLabel="TNGO" />;
}

function Screen({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Mark />
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      {children}
    </ScrollView>
  );
}

function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <View>
      <Text accessibilityRole="alert" style={styles.text}>{error instanceof AppError ? errorMessage[error.code] : "Unable to load. Please try again."}</Text>
      <Pressable accessibilityRole="button" onPress={retry}><Text style={styles.word}>Retry</Text></Pressable>
    </View>
  );
}

function Home({ navigation, api, connected }: NativeStackScreenProps<Routes, "Home"> & { api: Api; connected: boolean }) {
  const [brands, setBrands] = useState<BrandCard[] | null>(null);
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!connected) { setError(new AppError("OFFLINE")); return; }
    const controller = new AbortController();
    api.request("/api/mobile/v1/catalogue", parseBrands, { signal: controller.signal, auth: "optional" })
      .then((value) => { setBrands(value); setError(undefined); })
      .catch((reason) => setError(reason));
    return () => controller.abort();
  }, [api, attempt, connected]);
  return (
    <Screen title="Brands">
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Account")}><Text style={styles.label}>ACCOUNT</Text></Pressable>
      {error ? <Failure error={error} retry={() => setAttempt((value) => value + 1)} /> : !brands ? <Text style={styles.text}>Loading brands…</Text> : brands.map((brand) => (
        <Pressable key={brand.slug} style={styles.card} accessibilityRole="button" onPress={() => navigation.navigate("Brand", { slug: brand.slug })}>
          <Text style={styles.title}>{brand.name}</Text>
        </Pressable>
      ))}
    </Screen>
  );
}

function Brand({ route, navigation, api, connected, analytics }: NativeStackScreenProps<Routes, "Brand"> & { api: Api; connected: boolean; analytics: PostHog | null }) {
  const [brand, setBrand] = useState<BrandPage | null>(null);
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const [flaresOn, setFlaresOn] = useState(false);
  useEffect(() => {
    captureAppEvent("brand_page_viewed", { brand_slug: route.params.slug });
  }, [route.params.slug]);
  useEffect(() => {
    let alive = true;
    void flaresFlagEnabled(route.params.slug).then((on) => { if (alive) setFlaresOn(on); });
    return () => { alive = false; };
  }, [analytics, route.params.slug]);
  useEffect(() => {
    if (!connected) { setError(new AppError("OFFLINE")); return; }
    const controller = new AbortController();
    api.request(`/api/mobile/v1/brands/${route.params.slug}`, parseBrand, { signal: controller.signal, auth: "optional" })
      .then((value) => { setBrand(value); setError(undefined); })
      .catch((reason) => setError(reason));
    return () => controller.abort();
  }, [api, attempt, connected, route.params.slug]);
  return (
    <Screen title={brand?.name ?? "Brand"}>
      {error ? <Failure error={error} retry={() => setAttempt((value) => value + 1)} /> : !brand ? <Text style={styles.text}>Loading…</Text> : (
        <>
          {brand.disclosure ? <Text style={styles.text}>{brand.disclosure}</Text> : null}
          <Rail title="Films" empty={brand.films.length === 0}>
            {brand.films.map((film) => (
              <Pressable key={film.id} accessibilityRole="button" onPress={() => navigation.navigate("Watch", { id: film.id })}>
                {film.artworkPath ? <Image source={{ uri: TEST_SITE + film.artworkPath }} style={styles.posterFilm} /> : <View style={styles.posterFilm} />}
                <Text style={styles.title}>{film.title}</Text>
              </Pressable>
            ))}
          </Rail>
          <Rail title="Stories" empty={brand.stories.length === 0}>
            {brand.stories.map((film) => (
              <Pressable key={film.id} accessibilityRole="button" onPress={() => navigation.navigate("Watch", { id: film.id })}>
                {film.artworkPath ? <Image source={{ uri: TEST_SITE + film.artworkPath }} style={styles.posterStory} /> : <View style={styles.posterStory} />}
                <Text style={styles.title}>{film.title}</Text>
              </Pressable>
            ))}
          </Rail>
          <Rail title="Flares" empty={!flaresOn || brand.flares.length === 0}>
            {brand.flares.map((flare) => (
              <Pressable key={flare.id} accessibilityRole="button" onPress={() => { captureAppEvent("flare_viewed", { brand_slug: brand.slug }); navigation.navigate("Flare", { brand: brand.slug, flare }); }}>
                <Image source={{ uri: TEST_SITE + flare.imagePath }} style={styles.posterFlare} />
                <Text style={styles.title}>{flare.title}</Text>
              </Pressable>
            ))}
          </Rail>
        </>
      )}
    </Screen>
  );
}

function Rail({ title, empty, children }: { title: string; empty: boolean; children: React.ReactNode }) {
  if (empty) return null;
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{title.toUpperCase()}</Text>
      <ScrollView horizontal contentContainerStyle={{ gap: 12 }}>{children}</ScrollView>
    </View>
  );
}

function Watch({ route, navigation, api, connected }: NativeStackScreenProps<Routes, "Watch"> & { api: Api; connected: boolean }) {
  const [page, setPage] = useState<FilmPage | null>(null);
  const [manifest, setManifest] = useState<string | null>(null);
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const [reaction, setReaction] = useState<"hit" | "miss" | "bunker" | null>(null);
  useEffect(() => {
    if (!connected) { setError(new AppError("OFFLINE")); return; }
    const controller = new AbortController();
    api.request(`/api/mobile/v1/films/${route.params.id}`, parseFilm, { signal: controller.signal, auth: "optional" })
      .then(async (film) => {
        setPage(film);
        const playback = await api.request(film.film.playbackPath, parseManifest, { signal: controller.signal, auth: "optional" });
        setManifest(playback);
        setError(undefined);
      })
      .catch((reason) => setError(reason));
    return () => controller.abort();
  }, [api, attempt, connected, route.params.id]);
  return (
    <Screen title={page?.film.title ?? "Film"}>
      {error ? <Failure error={error} retry={() => setAttempt((value) => value + 1)} /> : !page || !manifest ? <Text style={styles.text}>Loading film…</Text> : (
        <Player
          manifest={manifest}
          portrait={page.film.row === "stories"}
          onPlay={() => captureAppEvent("film_play_started", { brand_slug: page.brandSlug, film_id: page.film.id })}
          onEnd={() => captureAppEvent("film_watched_to_end", { brand_slug: page.brandSlug, film_id: page.film.id })}
          onFail={() => captureAppEvent("player_failed", { brand_slug: page.brandSlug, film_id: page.film.id })}
          onFlip={() => { if (page.film.watchPath) void Share.share({ message: `${TEST_SITE}${page.film.watchPath}` }); }}
          flipReady={Boolean(page.film.watchPath)}
          reaction={reaction}
          onReaction={setReaction}
        />
      )}
      {page && page.upNext.length > 0 && (
        <View style={styles.row}>
          <Text style={styles.label}>UP NEXT</Text>
          {page.upNext.map((item) => (
            <Pressable key={item.id} accessibilityRole="button" onPress={() => navigation.replace("Watch", { id: item.id })}>
              <Text style={styles.title}>{item.title}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

function Player({
  manifest, portrait, onPlay, onEnd, onFail, onFlip, flipReady, reaction, onReaction,
}: {
  manifest: string;
  portrait: boolean;
  onPlay: () => void;
  onEnd: () => void;
  onFail: () => void;
  onFlip: () => void;
  flipReady: boolean;
  reaction: "hit" | "miss" | "bunker" | null;
  onReaction: (value: "hit" | "miss" | "bunker" | null) => void;
}) {
  const player = useVideoPlayer(manifest, (item) => { item.staysActiveInBackground = false; item.timeUpdateEventInterval = 0.5; });
  const status = useEvent(player, "statusChange", { status: player.status });
  const playingEvent = useEvent(player, "playingChange", { isPlaying: player.playing });
  const started = useRef(false);
  const failed = useRef(false);
  const endRef = useRef(onEnd);
  const failRef = useRef(onFail);
  endRef.current = onEnd;
  failRef.current = onFail;
  useEffect(() => {
    const end = player.addListener("playToEnd", () => endRef.current());
    return () => end.remove();
  }, [player]);
  useEffect(() => {
    if (status.status === "error" && !failed.current) {
      failed.current = true;
      failRef.current();
    }
  }, [status.status]);
  const playing = playingEvent.isPlaying;
  return (
    <View style={styles.card}>
      <VideoView style={portrait ? styles.videoStory : styles.videoFilm} player={player} nativeControls={false} allowsPictureInPicture={false} accessibilityLabel="Film player" />
      <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? "Pause" : "Play"} style={styles.control} onPress={() => {
          if (player.playing) player.pause();
          else { player.play(); if (!started.current) { started.current = true; onPlay(); } }
        }}>
          <Text style={styles.icon}>{playing ? "❚❚" : "▶"}</Text>
        </Pressable>
        <Word icon="↗" word="Flip" pressed={false} disabled={!flipReady} onPress={onFlip} />
        <Word icon="+" word="Hit" pressed={reaction === "hit"} onPress={() => onReaction(reaction === "hit" ? null : "hit")} />
        <Word icon="–" word="Miss" pressed={reaction === "miss"} onPress={() => onReaction(reaction === "miss" ? null : "miss")} />
        <Word icon="■" word="Bunker" pressed={reaction === "bunker"} onPress={() => onReaction(reaction === "bunker" ? null : "bunker")} />
      </View>
      <Text style={styles.text}>Hit, Miss and Bunker stay on this phone until the Flares board is connected. Payments stay in Stripe test mode.</Text>
    </View>
  );
}

function Word({ icon, word, pressed, disabled, onPress }: { icon: string; word: string; pressed: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={word} accessibilityState={{ selected: pressed, disabled }} disabled={disabled} style={styles.control} onPress={onPress}>
      <Text style={styles.icon}>{icon}</Text>
      <Text style={[styles.word, pressed ? { color: colors.accent } : null]}>{word}</Text>
    </Pressable>
  );
}

function FlareScreen({ route }: NativeStackScreenProps<Routes, "Flare">) {
  const flare = route.params.flare;
  return (
    <Screen title={flare.title}>
      <Image source={{ uri: TEST_SITE + flare.imagePath }} style={{ width: "100%", aspectRatio: 4 / 5, backgroundColor: colors.deep }} accessibilityLabel={flare.title} />
      {flare.description ? <Text style={styles.text}>{flare.description}</Text> : null}
    </Screen>
  );
}

function Account({ navigation, signedIn, clerkReady, signOut }: NativeStackScreenProps<Routes, "Account"> & { signedIn: boolean; clerkReady: boolean; signOut: () => Promise<void> }) {
  return (
    <Screen title="Account">
      {clerkReady ? <TestSignIn onDone={() => navigation.navigate("Home")} /> : (
        <Text style={styles.text}>Sign-in needs the test Clerk key on the build. Add the GitHub secret TEST_CLERK_PUBLISHABLE_KEY, then build the Android preview. Do not paste the key into chat.</Text>
      )}
      {signedIn && <Pressable accessibilityRole="button" onPress={() => void signOut()}><Text style={styles.word}>Sign out</Text></Pressable>}
      <Text style={styles.text}>Stripe stays in test mode. Buying a film inside the app store still needs your decision, so this build cannot take a payment.</Text>
      <Text style={styles.text}>The TV app comes after this phone build is accepted. Television will show the full TNGO wordmark.</Text>
    </Screen>
  );
}
