import { MessagesScreen } from "./messages-screen.tsx";
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  TextInput,
  View,
  useWindowDimensions,
  useColorScheme,
} from "react-native";
import {
  NavigationContainer,
  DarkTheme,
  useNavigationContainerRef,
} from "@react-navigation/native";
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { openBrowserAsync } from "expo-web-browser";
import { TriggerAuthProvider, useTriggerAuth } from "./trigger-auth.tsx";
import { PostHogMaskView, PostHogSurveyProvider, type PostHog } from "posthog-react-native";
import { createTransport } from "./transport.ts";
import { AppError, errorMessage } from "./contracts.ts";
import {
  parseBrand,
  isProofResearchChannel,
  parseFilm,
  parseManifest,
  type BrandPage,
  type FilmPage,
  type FlareCard,
} from "./catalogue.ts";
import { SITE, triggerConfiguration, triggerDeletionReady } from "./runtime.ts";
import {
  captureAppEvent,
  flaresFlagEnabled,
  shutdownAppAnalytics,
  startAppAnalytics,
} from "./analytics.ts";
import { TriggerSignIn, UnavailableSignIn } from "./sign-in.tsx";
import {
  colors,
  themeColors,
  ThemeModeContext,
  useThemeMode,
  useThemeColors,
  resolveTheme,
  type ThemePreference,
} from "./theme.ts";
import * as SecureStore from "expo-secure-store";
import { WatchScreen, type WatchFormat, type WatchTab } from "./watch-screen.tsx";
import { FilmRail, SquadMemberScreen } from "./squad-screens.tsx";
import { NewsArticleScreen } from "./news-article-screen.tsx";
import { SearchScreen } from "./search-screen.tsx";
import { useStoreOn } from "./store-switch.ts";
import { StoreScreen } from "./store-screen.tsx";
import { LiveShoppingEntry, LiveShoppingScreen, LiveShowScreen } from "./live-shopping-screen.tsx";
import {
  TngoAlertsIcon,
  TngoEventsIcon,
  TngoFeedIcon,
  TngoHomeIcon,
  TngoMessagesIcon,
  TngoSearchIcon,
  TngoStoreIcon,
  TngoWatchIcon,
} from "./icons/tngo-icons.tsx";
import {
  Action,
  EmptyMedia,
  FoundationIcon,
  Copy,
  Mark,
  Rail,
  Picture,
  Chip,
  Tile,
  palette,
  type Mode,
} from "./foundations.tsx";
import {
  academyChannels,
  newsSections,
  parseChannels,
  parseCourses,
  parseNews,
  siteImage,
  type Course,
  type NewsItem,
} from "./site-data.ts";
import { Player } from "./player.tsx";
import { PhoneAlerts, forgetPhone, useAlertTaps, useAlertUpkeep } from "./phone-alerts.tsx";
import { clearPendingAlertIntent, consumePendingAlertIntent } from "./phone-alerts-state.ts";
import { createFilmActions } from "./film-actions.ts";
import { LearnerCourseScreen, LessonScreen } from "./learning-screens.tsx";
import {
  MyLearningScreen,
  PublicCourseScreen,
  PreviewScreen,
  CatalogueCourseTile,
} from "./academy-read-screens.tsx";
import { disposeAllLessonFiles, initializeLessonFiles } from "./lesson-files.tsx";
import { HomeScreen } from "./home-screen.tsx";
import { CalendarScreen, CalendarEventScreen } from "./calendar-screens.tsx";
import { AccountComplianceSection, parseDeletionResult } from "./account-compliance.tsx";
import { clearAccountChat, useChat } from "./chat-session.ts";
import { publicHref } from "./public-content.ts";
import { usePublicResource } from "./public-resource.ts";

import {
  SocialFeedScreen,
  SocialFlareScreen,
  SocialProfileScreen,
  SocialDiscoverScreen,
  SocialNotificationsScreen,
  SocialStoryScreen,
} from "./social-screens.tsx";
import { NativeAccess } from "./native-access.ts";
import { isCourseId } from "./academy-identifiers.ts";
import { NativeFlareComposer } from "./flare-composer.tsx";
import { NativeStoryComposer } from "./story-composer.tsx";

import { InviteLinks } from "./invite-links.tsx";
import { OnTheRangeScreen } from "./on-the-range/screen.tsx";
import { clearRangeJournal } from "./on-the-range/storage.ts";
import { rangeLinkId } from "./on-the-range/links.ts";

type Routes = {
  Home: undefined;
  OnTheRange: { drillId?: string } | undefined;
  Store: undefined;
  LiveShopping: undefined;
  LiveShow: { id: string };
  Brands: undefined;
  Brand: { slug: string };
  BrandFlare: { slug: string; id: string };
  SquadMember: { slug: string };
  Search: undefined;
  Article: { slug: string };
  Watch: { format?: WatchFormat; tab?: WatchTab } | undefined;
  Player: { id: string; storyIds?: string[] };
  Academy: undefined;
  AcademyChannel: { slug: string };
  PublicCourse: { id: string; slug: string };
  MyLearning: undefined;
  Preview: { courseId: string; courseSlug: string; lessonId: string };
  LearnerCourse: { id: string; slug: string };
  Lesson: { courseId: string; courseSlug: string; lessonId: string };
  News: { section?: NewsItem["section"] } | undefined;
  Calendar: { month?: string } | undefined;
  CalendarEvent: { id: string };
  Account: undefined;
  SignIn: undefined;
  SocialFeed: undefined;
  SocialBunker: undefined;
  SocialFlare: { id: string };
  SocialProfile: { id?: string } | undefined;
  SocialCreate: { draftId?: string } | undefined;
  SocialDiscover: { mode?: "discover" | "following" | "followers" } | undefined;
  SocialNotifications: undefined;
  SocialStory: { id: string };
  SocialStoryCreate: undefined;
  SocialMessages: { peerId?: string; flareId?: string } | undefined;
};
type Props = NativeStackScreenProps<Routes>;
type Api = ReturnType<typeof createTransport>;
const Stack = createNativeStackNavigator<Routes>();
const tabs = ["Home", "Feed", "Watch", "Store", "Events"] as const;
/** Bottom tab glyphs: proprietary TNGO icons on the Cinema Black bar. */
const tabIcons = {
  Home: TngoHomeIcon,
  Feed: TngoFeedIcon,
  Watch: TngoWatchIcon,
  Store: TngoStoreIcon,
  Events: TngoEventsIcon,
} as const;
const tabRoutes = {
  Home: "Home",
  Feed: "SocialFeed",
  Watch: "Watch",
  Store: "Store",
  Events: "Calendar",
} as const;
const anonymousToken = async () => null;
const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.page,
    card: colors.page,
    text: colors.text,
    primary: colors.accent,
  },
};
/** A page of the site over the app, so closing it returns to the same screen. */
const openInApp = (path: string) => {
  if (/^\/(?!\/)/.test(path))
    void openBrowserAsync(SITE + path).catch(() => Linking.openURL(SITE + path));
};
const openSite = (path: string) => {
  if (/^\/(?!\/)/.test(path)) void Linking.openURL(SITE + path);
};
export default function App() {
  useEffect(() => {
    try {
      initializeLessonFiles();
    } catch {
      /* The file viewer reports storage failure when opened. */
    }
  }, []);
  const [loaded, error] = useFonts({
    Barlow: require("../assets/fonts/Barlow-Regular.ttf"),
    BarlowMedium: require("../assets/fonts/Barlow-Medium.ttf"),
    BarlowSemi: require("../assets/fonts/Barlow-SemiBold.ttf"),
    BarlowBold: require("../assets/fonts/Barlow-Bold.ttf"),
  });
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      {triggerConfiguration() ? (
        <TriggerAuthProvider>
          <SignedApp />
        </TriggerAuthProvider>
      ) : (
        <PhoneApp
          token={anonymousToken}
          signedIn={false}
          authReady={false}
          signOut={async () => {}}
        />
      )}
    </SafeAreaProvider>
  );
}
function SignedApp() {
  const { getToken, isSignedIn, signOut, userId } = useTriggerAuth();
  const token = useCallback(() => getToken(), [getToken]);
  return (
    <PhoneApp
      key={userId ?? "signed-out"}
      token={token}
      signedIn={Boolean(isSignedIn)}
      authReady
      userId={userId ?? undefined}
      signOut={() => signOut()}
    />
  );
}
function PhoneApp({
  token,
  signedIn,
  authReady,
  signOut,
  userId,
}: {
  token: () => Promise<string | null>;
  signedIn: boolean;
  authReady: boolean;
  signOut: () => Promise<void>;
  userId?: string;
}) {
  const system = useColorScheme();
  const [preference, setPreference] = useState<ThemePreference>("light");
  const [preferenceReady, setPreferenceReady] = useState(false);
  const [preferenceError, setPreferenceError] = useState(false);
  useEffect(() => {
    let alive = true;
    const read =
      Platform.OS === "web"
        ? Promise.resolve().then(() => globalThis.localStorage?.getItem("tngo-appearance"))
        : SecureStore.getItemAsync("tngo-appearance");
    void read
      .then((value) => {
        if (alive && (value === "light" || value === "dark" || value === "system"))
          setPreference(value);
      })
      .catch(() => {
        if (alive) setPreferenceError(true);
      })
      .finally(() => {
        if (alive) setPreferenceReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  const changePreference = (value: ThemePreference) => {
    setPreference(value);
    setPreferenceError(false);
    const write =
      Platform.OS === "web"
        ? Promise.resolve().then(() => globalThis.localStorage?.setItem("tngo-appearance", value))
        : SecureStore.setItemAsync("tngo-appearance", value);
    void write.catch(() => setPreferenceError(true));
  };
  const mode = resolveTheme(preference, system);
  const api = useMemo(
    () => createTransport(SITE, token, fetch, { accountDeletion: triggerDeletionReady() }),
    [token],
  );
  const [analytics, setAnalytics] = useState<PostHog | null>(null);
  useEffect(() => {
    let alive = true;
    void startAppAnalytics(SITE).then((client) => {
      if (alive) setAnalytics(client);
    });
    return () => {
      alive = false;
      api.clear();
    };
  }, [api]);
  const dimensions = useWindowDimensions();
  const width = Platform.OS === "web" ? Math.min(dimensions.width, 390) : dimensions.width;
  const storeOn = useStoreOn(api);
  const screens = useNavigationContainerRef<Routes>();
  const pendingRangeLink = useRef<string | null>(null);
  const openRangeLink = useCallback(() => {
    if (screens.isReady() && pendingRangeLink.current) {
      const drillId = pendingRangeLink.current;
      pendingRangeLink.current = null;
      screens.navigate("OnTheRange", { drillId });
    }
  }, [screens]);
  useEffect(() => {
    let live = true;
    const receive = (raw: string | null) => {
      const id = rangeLinkId(raw);
      if (live && id) {
        pendingRangeLink.current = id;
        openRangeLink();
      }
    };
    void Linking.getInitialURL()
      .then(receive)
      .catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => receive(url));
    return () => {
      live = false;
      sub.remove();
    };
  }, [openRangeLink]);
  const openAlerts = useCallback(() => {
    if (!authReady || !signedIn || !userId || !screens.isReady()) return;
    const intent = consumePendingAlertIntent(userId);
    if (!intent) return;
    screens.navigate(intent.route);
  }, [authReady, signedIn, userId, screens]);
  useAlertUpkeep(api, authReady, signedIn);
  useAlertTaps(() => {
    openAlerts();
  });
  // A tap that started the app waits for the sign-in and navigation container to be ready.
  useEffect(() => {
    openAlerts();
  }, [openAlerts]);
  const props = {
    api,
    token,
    width,
    storeOn,
    signedIn,
    authReady,
    userId,
    preference,
    preferenceReady,
    preferenceError,
    changePreference,
    signOut: async () => {
      clearPendingAlertIntent();
      disposeAllLessonFiles();
      await shutdownAppAnalytics().catch(() => {});
      await forgetPhone(api);
      api.clear();
      await signOut();
    },
  };
  const navigation = (
    <ThemeModeContext.Provider value={mode}>
      <View style={{ flex: 1, backgroundColor: colors.deep, alignItems: "center" }}>
        <View style={{ flex: 1, width }}>
          <InviteLinks>
            <NavigationContainer
              ref={screens}
              onReady={() => {
                openAlerts();
                openRangeLink();
              }}
              theme={{
                ...theme,
                dark: mode === "dark",
                colors: {
                  ...theme.colors,
                  ...{
                    background: themeColors[mode].page,
                    card: themeColors[mode].page,
                    text: themeColors[mode].text,
                  },
                },
              }}
            >
              <Stack.Navigator screenOptions={{ headerShown: false }}>
                {(["Home", "Watch", "Store", "Brands", "Academy", "News", "Account"] as const).map(
                  (name) => (
                    <Stack.Screen key={name} name={name}>
                      {(screen) => <Page {...screen} {...props} />}
                    </Stack.Screen>
                  ),
                )}
                {(
                  [
                    "SocialFeed",
                    "SocialBunker",
                    "SocialFlare",
                    "SocialProfile",
                    "SocialCreate",
                    "SocialDiscover",
                    "SocialNotifications",
                    "SocialStory",
                    "SocialStoryCreate",
                    "SocialMessages",
                  ] as const
                ).map((name) => (
                  <Stack.Screen key={name} name={name}>
                    {(screen) => <Page {...screen} {...props} />}
                  </Stack.Screen>
                ))}
                <Stack.Screen name="Brand">
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
                {(
                  [
                    "BrandFlare",
                    "SquadMember",
                    "Search",
                    "Article",
                    "LiveShopping",
                    "LiveShow",
                  ] as const
                ).map((name) => (
                  <Stack.Screen key={name} name={name}>
                    {(screen) => <Page {...screen} {...props} />}
                  </Stack.Screen>
                ))}
                <Stack.Screen name="AcademyChannel">
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
                <Stack.Screen name="Player">
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
                <Stack.Screen name="SignIn">
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
                {(["PublicCourse", "MyLearning", "Preview"] as const).map((name) => (
                  <Stack.Screen key={name} name={name}>
                    {(screen) => <Page {...screen} {...props} />}
                  </Stack.Screen>
                ))}
                <Stack.Screen name="LearnerCourse">
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
                <Stack.Screen name="Lesson">
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
                <Stack.Screen name="OnTheRange">
                  {({ navigation, route }) => (
                    <OnTheRangeScreen
                      accountId={signedIn ? userId : undefined}
                      key={route.params?.drillId ?? "catalog"}
                      initialId={route.params?.drillId}
                      onClose={() => navigation.goBack()}
                      onSignIn={() => navigation.navigate("SignIn")}
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen name="Calendar">
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
                <Stack.Screen name="CalendarEvent">
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
              </Stack.Navigator>
            </NavigationContainer>
          </InviteLinks>
        </View>
      </View>
    </ThemeModeContext.Provider>
  );
  return analytics ? (
    <PostHogSurveyProvider client={analytics}>{navigation}</PostHogSurveyProvider>
  ) : (
    navigation
  );
}
function Status({
  resource,
  mode = "light",
}: {
  resource: { data: unknown; error: unknown; retry: () => void };
  mode?: Mode;
}) {
  if (resource.error)
    return (
      <View style={{ gap: 16 }}>
        <Copy mode={mode}>
          {resource.error instanceof AppError
            ? errorMessage[resource.error.code]
            : errorMessage.UNAVAILABLE}
        </Copy>
        <Action label="Retry" onPress={resource.retry} mode={mode} />
      </View>
    );
  return resource.data === undefined ? (
    <ActivityIndicator accessibilityLabel="Loading" color={colors.accent} />
  ) : null;
}
function Page({
  route,
  navigation,
  api,
  token,
  width,
  signedIn,
  authReady,
  signOut,
  userId,
  preference,
  preferenceReady,
  preferenceError,
  changePreference,
  storeOn,
}: Props & {
  storeOn: boolean;
  preference: ThemePreference;
  preferenceReady: boolean;
  preferenceError: boolean;
  changePreference: (value: ThemePreference) => void;
  api: Api;
  token: () => Promise<string | null>;
  width: number;
  signedIn: boolean;
  authReady: boolean;
  signOut: () => Promise<void>;
  userId?: string;
}) {
  const preferredMode = useThemeMode();
  const cinema = ["Player", "SocialStory"].includes(route.name);
  // The social lane still owns its fixed dark screen surfaces.
  const social = route.name.startsWith("Social");
  const mode: Mode =
    cinema || social || route.name === "SignIn"
      ? "dark"
      : ["Calendar", "CalendarEvent"].includes(route.name)
        ? "light"
        : preferredMode;
  // Feed and Bunker follow the member's own light or dark choice, so the space under them does too.
  const page = ["SocialFeed", "SocialBunker"].includes(route.name) ? preferredMode : mode;
  const active = social
    ? "Feed"
    : ["Calendar", "CalendarEvent"].includes(route.name)
      ? "Events"
      : [
            "Watch",
            "Player",
            "Academy",
            "AcademyChannel",
            "PublicCourse",
            "MyLearning",
            "LearnerCourse",
            "Lesson",
            "Preview",
            "Brand",
            "Brands",
            "BrandFlare",
            "SquadMember",
            "LiveShopping",
            "LiveShow",
          ].includes(route.name)
        ? "Watch"
        : route.name === "Store"
          ? "Store"
          : "Home";
  const socialNavigation = {
    createStory: () => navigation.navigate("SocialStoryCreate"),
    // Each chat is its own screen, so going back leads to the list.
    messages: (peerId?: string, flareId?: string) =>
      peerId || flareId
        ? navigation.push("SocialMessages", { peerId, flareId })
        : navigation.navigate("SocialMessages"),
    feed: () => navigation.navigate("SocialFeed"),
    bunker: () => navigation.navigate("SocialBunker"),
    create: () => navigation.navigate("SocialCreate"),
    editDraft: (id: string) => navigation.navigate("SocialCreate", { draftId: id }),
    flare: (id: string) => navigation.navigate("SocialFlare", { id }),
    profile: (id: string) => navigation.navigate("SocialProfile", { id }),
    story: (id: string) => navigation.navigate("SocialStory", { id }),
    film: (id: string) => navigation.navigate("Player", { id }),
    course: (id: string, slug: string) =>
      isCourseId(id)
        ? navigation.navigate("PublicCourse", { id, slug })
        : openSite(`/academy/courses/${slug}`),
    discover: (mode?: "discover" | "following" | "followers") =>
      navigation.navigate("SocialDiscover", { mode }),
    website: (path: string) => openSite(path),
    account: () => navigation.navigate("Account"),
    brand: (slug: string) => navigation.navigate("Brand", { slug }),
    member: (slug: string) => navigation.navigate("SquadMember", { slug }),
  };
  const safeInsets = useSafeAreaInsets();
  const screenHeight = useWindowDimensions().height - safeInsets.top - safeInsets.bottom;
  const search = ["Watch", "News", "Academy", "Brands"].includes(route.name);
  const [query, setQuery] = useState("");
  const openPublic = (value: string) => {
    const href = publicHref(value);
    if (!href) return;
    const url = new URL(href, SITE),
      path = url.pathname;
    if (url.origin !== SITE) {
      void Linking.openURL(url.href);
      return;
    }
    if (path === "/brands/proof-research") return;
    if (path === "/social") navigation.navigate("SocialFeed");
    else if (path === "/") navigation.navigate("Home");
    else if (path === "/brands") navigation.navigate("Brands");
    else if (/^\/brands\/[a-z0-9-]+$/.test(path)) {
      const slug = path.split("/")[2],
        flare = /^#flare-([A-Za-z0-9_-]{1,80})$/.exec(url.hash)?.[1];
      if (flare) navigation.navigate("BrandFlare", { slug, id: flare });
      else navigation.navigate("Brand", { slug });
    } else if (path === "/on-the-range") navigation.navigate("OnTheRange");
    else if (rangeLinkId(SITE + path))
      navigation.navigate("OnTheRange", { drillId: path.split("/")[2] });
    else if (path === "/shooting-sports") navigation.navigate("Watch", { tab: "Range Day" });
    else if (path === "/live-shopping") navigation.navigate("LiveShopping");
    else if (/^\/live-shopping\/[A-Za-z0-9_-]{1,80}$/.test(path))
      navigation.navigate("LiveShow", { id: path.split("/")[2] });
    else if (path === "/creators") navigation.navigate("Watch", { tab: "Squad" });
    else if (/^\/creators\/(?!onboarding$|sign-up$)[a-z0-9-]+$/.test(path))
      navigation.navigate("SquadMember", { slug: path.split("/")[2] });
    else if (/^\/news\/[a-z0-9-]{1,100}$/.test(path))
      navigation.push("Article", { slug: path.split("/")[2] });
    else if (/^\/social\/flares\/[A-Za-z0-9_-]{1,80}$/.test(path)) {
      if (signedIn) navigation.navigate("SocialFlare", { id: path.split("/")[3] });
      else navigation.navigate("SignIn");
    } else if (path === "/academy/my-learning")
      navigation.navigate(signedIn ? "MyLearning" : "SignIn");
    else if (path === "/academy") navigation.navigate("Academy");
    else if (academyChannels.some(([id]) => path === `/academy/${id}`))
      navigation.navigate("AcademyChannel", { slug: path.split("/")[2] });
    else if (path === "/news")
      navigation.navigate("News", {
        section: newsSections.find(([id]) => url.hash === `#${id}`)?.[0],
      });
    else if (path === "/calendar")
      navigation.navigate("Calendar", {
        month: url.searchParams.get("month") ?? undefined,
      });
    else if (/^\/calendar\/[a-z0-9][a-z0-9-]{0,99}$/.test(path))
      navigation.navigate("CalendarEvent", { id: path.split("/")[2] });
    else if (/^\/watch\/films\/[A-Za-z0-9_-]{1,80}$/.test(path))
      navigation.navigate("Player", { id: path.split("/")[3] });
    else if (path === "/watch" || path === "/watch/short-form")
      navigation.navigate("Watch", {
        format: path.endsWith("short-form")
          ? "stories"
          : url.searchParams.get("format") === "flares"
            ? "flares"
            : "films",
      });
    else if (path === "/sign-up") {
      if (signedIn) navigation.navigate("Account");
      else void Linking.openURL(SITE + "/sign-up");
    } else void Linking.openURL(SITE + path + url.search + url.hash);
  };
  const shopping = {
    api,
    width: width - 40,
    signedIn,
    storeOn,
    signIn: () => navigation.navigate("SignIn"),
    setUpProfile: () => navigation.navigate("SocialProfile"),
    buy: openInApp,
    play: (id: string) => navigation.navigate("Player", { id }),
    openShow: (id: string) => navigation.navigate("LiveShow", { id }),
    footer: <Footer />,
  };
  const openFlare = (slug: string, id: string) => navigation.navigate("BrandFlare", { slug, id });
  return (
    <>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.cinema }} edges={["top", "bottom"]}>
        <ThemeModeContext.Provider value="dark">
          <View
            style={{
              minHeight: 64,
              paddingHorizontal: 12,
              backgroundColor: colors.cinema,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Home"
              onPress={() => navigation.navigate("Home")}
              style={{ minWidth: 44, minHeight: 44, justifyContent: "center" }}
            >
              <Mark />
            </Pressable>
            <Copy kind="label" mode="dark" style={{ flex: 1 }}>
              {route.name === "Account"
                ? "Account"
                : route.name === "SocialMessages"
                  ? "Messages"
                  : route.name === "SocialNotifications"
                    ? "Alerts"
                    : route.name === "Search"
                      ? "Search"
                      : route.name === "LiveShopping" || route.name === "LiveShow"
                        ? "Live Shopping"
                        : active}
            </Copy>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Search"
              onPress={() => navigation.navigate("Search")}
              style={{
                minWidth: 44,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <TngoSearchIcon color={colors.text} />
            </Pressable>
            <HeaderMessages
              userId={signedIn ? userId : undefined}
              token={token}
              onPress={() => navigation.navigate(signedIn ? "SocialMessages" : "SignIn")}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              onPress={() => navigation.navigate(signedIn ? "SocialNotifications" : "SignIn")}
              style={{
                minWidth: 44,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <TngoAlertsIcon color={colors.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Account"
              onPress={() => navigation.navigate("Account")}
              style={{
                minWidth: 44,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <FoundationIcon name="Account" />
            </Pressable>
          </View>
        </ThemeModeContext.Provider>
        <ThemeModeContext.Provider value={mode}>
          {navigation.canGoBack() &&
            !Object.values(tabRoutes).some((name) => name === route.name) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                onPress={() => navigation.goBack()}
                style={{
                  backgroundColor: palette[mode].page,
                  paddingHorizontal: 20,
                  minHeight: 44,
                  justifyContent: "center",
                }}
              >
                <Copy mode={mode}>‹ Back</Copy>
              </Pressable>
            )}
          {search && (
            <View
              style={{
                paddingHorizontal: 20,
                paddingVertical: 12,
                backgroundColor: palette[mode].page,
              }}
            >
              <TextInput
                accessibilityLabel="Search this screen"
                placeholder="Search published titles"
                placeholderTextColor={palette[mode].muted}
                value={query}
                onChangeText={setQuery}
                style={{
                  backgroundColor: palette[mode].panel,
                  color: palette[mode].text,
                  borderWidth: 1,
                  borderColor: palette[mode].border,
                  padding: 12,
                  fontFamily: "Barlow",
                  fontSize: 16,
                }}
              />
            </View>
          )}
          {route.name === "SocialMessages" && (
            <View style={{ flex: 1, backgroundColor: palette[mode].page }}>
              {authReady ? (
                <PostHogMaskView style={{ flex: 1 }}>
                  <MessagesScreen
                    api={api}
                    target={(route.params as Routes["SocialMessages"])?.peerId}
                    sharedFlareId={(route.params as Routes["SocialMessages"])?.flareId}
                    open={socialNavigation.messages}
                    back={() => navigation.goBack()}
                    profile={socialNavigation.profile}
                    flare={socialNavigation.flare}
                  />
                </PostHogMaskView>
              ) : (
                <UnavailableSignIn />
              )}
            </View>
          )}
          <ScrollView
            // Messages scrolls by itself and keeps its composer in view.
            style={{
              display: route.name === "SocialMessages" ? "none" : "flex",
              flex: 1,
              backgroundColor: cinema ? colors.cinema : palette[page].page,
            }}
            contentContainerStyle={{ paddingBottom: 0 }}
            keyboardShouldPersistTaps="handled"
            scrollEnabled={route.name !== "SocialCreate"}
          >
            {(route.name === "SocialFeed" || route.name === "SocialBunker") && (
              <SocialFeedScreen
                key={route.name}
                bunker={route.name === "SocialBunker"}
                api={api}
                width={width - 40}
                navigate={socialNavigation}
                signIn={() => navigation.navigate("SignIn")}
                appearance={preference}
                onAppearance={changePreference}
              />
            )}
            {route.name === "SocialFlare" && (
              <SocialFlareScreen
                key={(route.params as Routes["SocialFlare"]).id}
                api={api}
                id={(route.params as Routes["SocialFlare"]).id}
                width={width - 40}
                navigate={socialNavigation}
              />
            )}
            {route.name === "SocialProfile" && (
              <SocialProfileScreen
                key={(route.params as Routes["SocialProfile"])?.id ?? "me"}
                api={api}
                id={(route.params as Routes["SocialProfile"])?.id}
                width={width - 40}
                navigate={socialNavigation}
              />
            )}
            {route.name === "SocialDiscover" && (
              <SocialDiscoverScreen
                key={(route.params as Routes["SocialDiscover"])?.mode ?? "discover"}
                api={api}
                navigate={socialNavigation}
                initialMode={(route.params as Routes["SocialDiscover"])?.mode}
              />
            )}
            {route.name === "SocialNotifications" && (
              <SocialNotificationsScreen
                api={api}
                navigate={socialNavigation}
                alerts={<PhoneAlerts api={api} />}
              />
            )}
            {route.name === "SocialStory" && (
              <SocialStoryScreen
                key={(route.params as Routes["SocialStory"]).id}
                api={api}
                id={(route.params as Routes["SocialStory"]).id}
              />
            )}
            {route.name === "SocialStoryCreate" && (
              <NativeStoryComposer
                api={api}
                width={width - 40}
                cancel={socialNavigation.feed}
                done={(id) => navigation.replace("SocialStory", { id })}
              />
            )}
            {route.name === "SocialCreate" && (
              <NativeFlareComposer
                key={(route.params as Routes["SocialCreate"])?.draftId ?? "new"}
                draftId={(route.params as Routes["SocialCreate"])?.draftId}
                api={api}
                width={width - 40}
                height={Math.max(200, screenHeight - 140)}
                cancel={() => navigation.navigate("SocialFeed")}
                done={(id) => navigation.replace("SocialFlare", { id })}
              />
            )}
            {route.name === "Brands" && (
              <Brands
                api={api}
                width={width}
                query={query}
                onBrand={(slug) => navigation.navigate("Brand", { slug })}
              />
            )}
            {route.name === "Brand" && (
              <Brand
                api={api}
                slug={(route.params as Routes["Brand"]).slug}
                width={width}
                play={(id, storyIds) => navigation.navigate("Player", { id, storyIds })}
                onFlare={openFlare}
              />
            )}
            {route.name === "BrandFlare" && (
              <BrandFlare
                key={(route.params as Routes["BrandFlare"]).id}
                api={api}
                {...(route.params as Routes["BrandFlare"])}
                width={width - 40}
                onBrand={() =>
                  navigation.navigate("Brand", {
                    slug: (route.params as Routes["BrandFlare"]).slug,
                  })
                }
              />
            )}
            {route.name === "SquadMember" && (
              <SquadMemberScreen
                key={(route.params as Routes["SquadMember"]).slug}
                api={api}
                slug={(route.params as Routes["SquadMember"]).slug}
                width={width - 40}
                play={(id, storyIds) => navigation.navigate("Player", { id, storyIds })}
                footer={<Footer />}
              />
            )}
            {route.name === "Search" && (
              <SearchScreen
                api={api}
                open={openPublic}
                people={() => navigation.navigate(signedIn ? "SocialDiscover" : "SignIn")}
              />
            )}
            {route.name === "Article" && (
              <NewsArticleScreen
                key={(route.params as Routes["Article"]).slug}
                api={api}
                slug={(route.params as Routes["Article"]).slug}
                width={width - 40}
                open={openPublic}
                footer={<Footer />}
              />
            )}
            {route.name === "Store" &&
              (storeOn ? (
                <>
                  <LiveShoppingEntry
                    api={api}
                    width={width - 40}
                    open={() => navigation.navigate("LiveShopping")}
                  />
                  <StoreScreen open={(url) => void Linking.openURL(url)} />
                </>
              ) : (
                <View style={{ padding: 20, gap: 24 }}>
                  <Copy kind="h1">Store</Copy>
                  <Copy>The Store is closed right now.</Copy>
                  <Action label="Go to Home" onPress={() => navigation.navigate("Home")} />
                </View>
              ))}
            {route.name === "LiveShopping" && <LiveShoppingScreen {...shopping} />}
            {route.name === "LiveShow" && (
              <LiveShowScreen
                key={(route.params as Routes["LiveShow"]).id}
                id={(route.params as Routes["LiveShow"]).id}
                {...shopping}
              />
            )}
            {route.name === "Home" && (
              <Home
                api={api}
                width={width - 40}
                open={openPublic}
                onFlare={openFlare}
                onMember={(slug) => navigation.navigate("SquadMember", { slug })}
              />
            )}
            {route.name === "Watch" && (
              <WatchScreen
                key={JSON.stringify(route.params ?? {})}
                api={api}
                width={width - 40}
                query={query}
                format={(route.params as Routes["Watch"])?.format}
                tab={(route.params as Routes["Watch"])?.tab}
                onBrand={(slug) => navigation.navigate("Brand", { slug })}
                onBrands={() => navigation.navigate("Brands")}
                onFlare={openFlare}
                onMember={(slug) => navigation.navigate("SquadMember", { slug })}
                open={openPublic}
                play={(id, storyIds) => navigation.navigate("Player", { id, storyIds })}
                academy={
                  <Academy
                    api={api}
                    width={width - 40}
                    query={query}
                    onChannel={(slug) => navigation.navigate("AcademyChannel", { slug })}
                    onCourse={(course) =>
                      navigation.navigate("PublicCourse", { id: course.id, slug: course.slug })
                    }
                    myLearning={() => navigation.navigate(signedIn ? "MyLearning" : "SignIn")}
                  />
                }
              />
            )}
            {(route.name === "Academy" || route.name === "AcademyChannel") && (
              <Academy
                api={api}
                width={width - 40}
                query={query}
                slug={
                  route.name === "AcademyChannel"
                    ? (route.params as Routes["AcademyChannel"]).slug
                    : undefined
                }
                onChannel={(slug) => navigation.navigate("AcademyChannel", { slug })}
                onCourse={(course) =>
                  navigation.navigate("PublicCourse", {
                    id: course.id,
                    slug: course.slug,
                  })
                }
                myLearning={() => navigation.navigate(signedIn ? "MyLearning" : "SignIn")}
              />
            )}
            {route.name === "MyLearning" && (
              <MyLearningScreen
                api={api}
                width={width - 40}
                footer={<Footer legal />}
                signIn={() => navigation.navigate("SignIn")}
                onCourse={(id, slug) => navigation.navigate("LearnerCourse", { id, slug })}
                onLesson={(courseId, courseSlug, lessonId) =>
                  navigation.navigate("Lesson", {
                    courseId,
                    courseSlug,
                    lessonId,
                  })
                }
              />
            )}
            {route.name === "PublicCourse" && (
              <PublicCourseScreen
                key={(route.params as Routes["PublicCourse"]).id}
                api={api}
                id={(route.params as Routes["PublicCourse"]).id}
                width={width - 40}
                signedIn={signedIn}
                signIn={() => navigation.navigate("SignIn")}
                learn={() => navigation.navigate("MyLearning")}
                footer={<Footer legal />}
                preview={(lessonId, courseSlug) =>
                  navigation.navigate("Preview", {
                    courseId: (route.params as Routes["PublicCourse"]).id,
                    courseSlug,
                    lessonId,
                  })
                }
                onCourse={(id, slug) => navigation.navigate("PublicCourse", { id, slug })}
                website={(slug) => openSite(`/academy/courses/${slug}`)}
              />
            )}
            {route.name === "Preview" && (
              <PreviewScreen
                key={`${(route.params as Routes["Preview"]).courseId}/${(route.params as Routes["Preview"]).lessonId}`}
                api={api}
                courseId={(route.params as Routes["Preview"]).courseId}
                lessonId={(route.params as Routes["Preview"]).lessonId}
                signIn={() => navigation.navigate("SignIn")}
                back={() =>
                  navigation.navigate("PublicCourse", {
                    id: (route.params as Routes["Preview"]).courseId,
                    slug: (route.params as Routes["Preview"]).courseSlug,
                  })
                }
              />
            )}
            {route.name === "LearnerCourse" && (
              <LearnerCourseScreen
                key={(route.params as Routes["LearnerCourse"]).id}
                api={api}
                id={(route.params as Routes["LearnerCourse"]).id}
                publicCourse={() =>
                  navigation.navigate("PublicCourse", route.params as Routes["LearnerCourse"])
                }
                onLesson={(lessonId) =>
                  navigation.navigate("Lesson", {
                    courseId: (route.params as Routes["LearnerCourse"]).id,
                    courseSlug: (route.params as Routes["LearnerCourse"]).slug,
                    lessonId,
                  })
                }
              />
            )}
            {route.name === "Lesson" && (
              <LessonScreen
                key={`${(route.params as Routes["Lesson"]).courseId}/${(route.params as Routes["Lesson"]).lessonId}`}
                api={api}
                courseId={(route.params as Routes["Lesson"]).courseId}
                lessonId={(route.params as Routes["Lesson"]).lessonId}
                back={() =>
                  navigation.navigate("LearnerCourse", {
                    id: (route.params as Routes["Lesson"]).courseId,
                    slug: (route.params as Routes["Lesson"]).courseSlug,
                  })
                }
                onLesson={(lessonId) =>
                  navigation.replace("Lesson", {
                    ...(route.params as Routes["Lesson"]),
                    lessonId,
                  })
                }
              />
            )}
            {route.name === "News" && (
              <News
                key={(route.params as Routes["News"])?.section ?? "all"}
                api={api}
                width={width - 40}
                query={query}
                initialSection={(route.params as Routes["News"])?.section}
                more={(section) => openPublic(`/news#${section}`)}
                open={openPublic}
              />
            )}
            {route.name === "Calendar" && (
              <CalendarScreen
                api={api}
                month={(route.params as Routes["Calendar"])?.month}
                onMonth={(month) => navigation.setParams({ month })}
                openEvent={(id) => navigation.navigate("CalendarEvent", { id })}
                footer={<Footer />}
              />
            )}
            {route.name === "CalendarEvent" && (
              <CalendarEventScreen
                key={(route.params as Routes["CalendarEvent"]).id}
                api={api}
                id={(route.params as Routes["CalendarEvent"]).id}
                width={width - 40}
                back={() => navigation.navigate("Calendar")}
                openEvent={(id) => navigation.replace("CalendarEvent", { id })}
                openLink={openPublic}
                footer={<Footer />}
              />
            )}
            {route.name === "Player" && (
              <FilmPlayer
                key={(route.params as Routes["Player"]).id}
                width={width - 40}
                more={(format) => navigation.navigate("Watch", { format })}
                api={api}
                signedIn={signedIn}
                signIn={() => navigation.navigate("SignIn")}
                join={() => openSite(signedIn ? "/account/billing" : "/sign-up")}
                id={(route.params as Routes["Player"]).id}
                storyIds={(route.params as Routes["Player"]).storyIds}
                play={(id) =>
                  navigation.replace("Player", {
                    id,
                    storyIds: (route.params as Routes["Player"]).storyIds,
                  })
                }
              />
            )}
            {route.name === "SignIn" &&
              (authReady ? (
                <TriggerSignIn onDone={() => navigation.navigate("Home")} />
              ) : (
                <UnavailableSignIn />
              ))}
            {route.name === "Account" && (
              <View
                style={{
                  paddingHorizontal: 20,
                  paddingTop: 24,
                  paddingBottom: 48,
                  gap: 32,
                }}
              >
                <Copy kind="h2">Account</Copy>
                <View style={{ gap: 12 }}>
                  <Copy kind="title">Appearance</Copy>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {(["light", "dark", "system"] as const).map((value) => (
                      <Chip
                        key={value}
                        label={value[0].toUpperCase() + value.slice(1)}
                        selected={preference === value}
                        onPress={() => {
                          if (preferenceReady) changePreference(value);
                        }}
                      />
                    ))}
                  </View>
                  {preferenceError && (
                    <Copy kind="small">
                      This look applies until you close the app. It could not be saved.
                    </Copy>
                  )}
                </View>
                <Action
                  label="Feed"
                  secondary
                  onPress={() => navigation.navigate(signedIn ? "SocialFeed" : "SignIn")}
                />
                <Action
                  label="My learning"
                  onPress={() => navigation.navigate(signedIn ? "MyLearning" : "SignIn")}
                />
                {signedIn ? (
                  <Action label="Sign out" raised onPress={() => void signOut().catch(() => {})} />
                ) : (
                  <Action label="Sign in" onPress={() => navigation.navigate("SignIn")} />
                )}
                {(() => {
                  const accountId = signedIn && authReady ? userId : undefined;
                  return (
                    <AccountComplianceSection
                      key={signedIn && authReady ? (accountId ?? "account-loading") : "signed-out"}
                      appearance={mode}
                      deletion={
                        accountId && triggerDeletionReady()
                          ? {
                              requestDeletion: () =>
                                api.request("/api/account/delete", parseDeletionResult, {
                                  method: "POST",
                                  body: { confirm: "DELETE" },
                                  idempotencyKey: `account-delete-${accountId}-${Date.now()}`,
                                  auth: "required",
                                }),
                              clearLocalData: async () => {
                                await clearRangeJournal(accountId);
                                await clearAccountChat(accountId);
                              },
                            }
                          : undefined
                      }
                      signOut={signOut}
                      openLink={openPublic}
                    />
                  );
                })()}
              </View>
            )}
          </ScrollView>
        </ThemeModeContext.Provider>
        <ThemeModeContext.Provider value="dark">
          <View
            accessibilityRole="tablist"
            style={{
              minHeight: 76,
              paddingHorizontal: 12,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: colors.cinema,
            }}
          >
            {tabs
              .filter((name) => name !== "Store" || storeOn)
              .map((name) => {
                const TabIcon = tabIcons[name];
                const ink = active === name ? colors.accent : colors.navIdle;
                return (
                  <Pressable
                    key={name}
                    onPress={() => navigation.navigate(tabRoutes[name])}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active === name }}
                    aria-selected={active === name}
                    accessibilityLabel={name}
                    style={{
                      minHeight: 56,
                      minWidth: 52,
                      justifyContent: "center",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <TabIcon active={active === name} color={ink} />
                    <Copy kind="small" mode="dark" style={{ color: ink }}>
                      {name}
                    </Copy>
                  </Pressable>
                );
              })}
          </View>
        </ThemeModeContext.Provider>
      </SafeAreaView>
    </>
  );
}
/** On every screen, so it takes the member from the app and works in a build without sign-in too. */
function HeaderMessages({
  userId,
  token,
  onPress,
}: {
  userId?: string;
  token: () => Promise<string | null>;
  onPress: () => void;
}) {
  const { chats } = useChat(false, userId, token);
  const unread = chats.reduce((sum, chat) => sum + (chat.state === "closed" ? 0 : chat.unread), 0);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? `Messages, ${unread} unread` : "Messages"}
      onPress={onPress}
      style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
    >
      <TngoMessagesIcon color={colors.text} />
      {!!unread && (
        <View
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            backgroundColor: colors.accent,
            borderRadius: 8,
            paddingHorizontal: 4,
          }}
        >
          <Copy kind="label" style={{ color: colors.onAccent }}>
            {unread > 99 ? "99+" : unread}
          </Copy>
        </View>
      )}
    </Pressable>
  );
}
function Brands({
  api,
  width,
  query,
  onBrand,
}: {
  api: Api;
  width: number;
  query: string;
  onBrand: (slug: string) => void;
}) {
  const colors = useThemeColors();
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request("/api/v1/channels/founding-brands", parseChannels, {
          signal,
          auth: "optional",
        }),
      [api],
    ),
  );
  const brands = (resource.data ?? []).filter(
    (brand) =>
      !isProofResearchChannel(brand.slug, brand.name) &&
      brand.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <View style={{ padding: 20, gap: 24, width }}>
      <Copy kind="h2">Brand Channels</Copy>
      <Status resource={resource} />
      {brands.map((brand) => (
        <Pressable
          key={brand.slug}
          accessibilityRole="button"
          accessibilityLabel={brand.name}
          onPress={() => onBrand(brand.slug)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 16,
            minHeight: 76,
            borderBottomWidth: 1,
            borderColor: colors.border,
          }}
        >
          {brand.logo && (
            <View style={{ padding: 12, backgroundColor: colors.cinema }}>
              <Image
                source={{ uri: brand.logo }}
                accessibilityLabel={brand.name}
                resizeMode="contain"
                style={{ width: 72, height: 40 }}
              />
            </View>
          )}
          <View style={{ flex: 1, gap: 6 }}>
            <Copy kind="label" muted>
              Brand Channel
            </Copy>
            <Copy kind="title">{brand.name}</Copy>
          </View>
          <Copy>›</Copy>
        </Pressable>
      ))}
      {resource.data && !brands.length && (
        <Copy muted>No published channels match your search.</Copy>
      )}
    </View>
  );
}
function Brand({
  api,
  slug,
  width,
  play,
  onFlare,
}: {
  api: Api;
  slug: string;
  width: number;
  play: (id: string, storyIds?: string[]) => void;
  onFlare: (slug: string, id: string) => void;
}) {
  const colors = useThemeColors();
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const [page, channels] = await Promise.all([
          api.request(`/api/mobile/v1/brands/${slug}`, parseBrand, {
            signal,
            auth: "optional",
          }),
          api.request("/api/v1/channels/founding-brands", parseChannels, {
            signal,
            auth: "optional",
          }),
        ]);
        return { page, channel: channels.find((c) => c.slug === slug) };
      },
      [api, slug],
    ),
  );
  const [flares, setFlares] = useState(true);
  useEffect(() => {
    let alive = true;
    void flaresFlagEnabled(slug).then((gate) => {
      if (alive) setFlares(gate !== false);
    });
    captureAppEvent("brand_page_viewed", { brand_slug: slug });
    return () => {
      alive = false;
    };
  }, [slug]);
  const page = resource.data?.page,
    channel = resource.data?.channel;
  // A channel without a phone banner shows its wide one, whole, rather than an empty screen.
  const tall = !channel || Boolean(channel.mobileBanner);
  const banner = tall ? channel?.mobileBanner : channel?.banner;
  const bannerRatio = tall ? 9 / 16 : 16 / 9;
  return (
    <View>
      <View style={{ padding: 20 }}>
        <Status resource={resource} />
      </View>
      <>
        <View
          style={{
            width,
            minHeight: width / bannerRatio,
            backgroundColor: colors.panel,
            justifyContent: "flex-end",
          }}
        >
          <View style={tall ? { position: "absolute", top: 0 } : undefined}>
            <Picture
              uri={banner ?? null}
              alt={channel?.bannerAlt ?? ""}
              width={width}
              ratio={bannerRatio}
            />
          </View>
          <View style={{ padding: 20, gap: 16 }}>
            <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
              {channel?.logo && (
                <View style={{ padding: 8, backgroundColor: colors.cinema }}>
                  <Image
                    source={{ uri: channel.logo }}
                    accessible={false}
                    resizeMode="contain"
                    style={{ width: 72, height: 40 }}
                  />
                </View>
              )}
              {page && (
                <Copy kind="h2" style={{ flex: 1 }}>
                  {page.name}
                </Copy>
              )}
            </View>
            {!!page?.films.length && <Action label="Play" onPress={() => play(page.films[0].id)} />}
          </View>
        </View>
        <View style={{ padding: 20, paddingTop: 32, gap: 48 }}>
          <MediaRows
            page={{
              films: page?.films ?? [],
              stories: page?.stories ?? [],
              flares: flares ? (page?.flares ?? []) : [],
            }}
            width={width - 40}
            play={play}
            onFlare={(id) => onFlare(slug, id)}
          />
          <View
            style={{
              minHeight: 144,
              backgroundColor: colors.panel,
              borderWidth: 1,
              borderColor: colors.border,
            }}
            testID="brand-about"
          >
            {channel?.description ? (
              <View style={{ padding: 24, gap: 16 }}>
                <Copy kind="small">About</Copy>
                <Copy>{channel.description}</Copy>
              </View>
            ) : (
              <>
                <EmptyMedia width={width - 40} ratio={(width - 40) / 144} rounded={false} />
                <View style={{ position: "absolute", left: 24, top: 24 }}>
                  <Copy kind="small">About</Copy>
                </View>
              </>
            )}
          </View>
          <Copy kind="h3">Links &amp; contact</Copy>
          <Action secondary label="Contact" onPress={() => openSite(`/brands/${slug}`)} />
          <Footer />
        </View>
      </>
    </View>
  );
}
function MediaRows({
  page,
  width,
  play,
  onFlare,
}: {
  page: Pick<BrandPage, "films" | "stories" | "flares">;
  width: number;
  play: (id: string, storyIds?: string[]) => void;
  onFlare: (id: string) => void;
}) {
  return (
    <>
      <FilmRail title="Films" items={page.films} width={width} play={play} />
      <FilmRail title="Stories" items={page.stories} width={width} play={play} />
      <Rail
        title="Flares"
        ratio={4 / 5}
        items={page.flares}
        width={width}
        render={(item) => {
          const f = item as FlareCard;
          return (
            <Tile
              title={f.title}
              uri={siteImage(f.imagePath)}
              ratio={4 / 5}
              width={width}
              onPress={() => onFlare(f.id)}
            />
          );
        }}
      />
    </>
  );
}
/** One Flare from a Brand Channel, whole. Flip shares its public link. */
function BrandFlare({
  api,
  slug,
  id,
  width,
  onBrand,
}: {
  api: Api;
  slug: string;
  id: string;
  width: number;
  onBrand: () => void;
}) {
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const page = await api.request(`/api/mobile/v1/brands/${slug}`, parseBrand, {
          signal,
          auth: "optional",
        });
        const flare = page.flares.find((item) => item.id === id);
        if (!flare) throw new AppError("NOT_FOUND");
        return { flare, brand: page.name };
      },
      [api, slug, id],
    ),
  );
  const flare = resource.data?.flare;
  return (
    <View style={{ padding: 20, gap: 24 }} testID="brand-flare">
      <Status resource={resource} />
      <Picture
        uri={siteImage(flare?.imagePath)}
        alt={flare?.description || flare?.title || ""}
        ratio={4 / 5}
        width={width}
      />
      {flare && (
        <>
          <Copy kind="title">{flare.title}</Copy>
          <Action
            label="Flip"
            onPress={() => {
              void Share.share({ message: `${SITE}/brands/${slug}#flare-${id}` }).catch(() => {});
            }}
          />
          <Action label={`${resource.data?.brand} Brand Channel`} secondary onPress={onBrand} />
        </>
      )}
    </View>
  );
}
function Academy({
  api,
  width,
  query,
  slug,
  onChannel,
  onCourse,
  myLearning,
}: {
  api: Api;
  width: number;
  query: string;
  slug?: string;
  onChannel: (slug: string) => void;
  onCourse: (course: Course) => void;
  myLearning: () => void;
}) {
  const colors = useThemeColors();
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request("/api/mobile/v1/catalogue", parseCourses, { signal, auth: "optional" }),
      [api],
    ),
  );
  const [price, setPrice] = useState<"all" | "free" | "paid">("all");
  const [priceOpen, setPriceOpen] = useState(false);
  const courses = (resource.data ?? []).filter(
    (c) =>
      (!slug || c.channel === slug) &&
      (price === "all" || c.accessModel === price) &&
      c.title.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <View style={{ padding: 20, paddingTop: 24, gap: 24 }}>
      <View
        style={{
          gap: 12,
          paddingBottom: 20,
          borderBottomWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Copy kind="label" mode="light">
          Instant Access
        </Copy>
        <Action label="My Academy" mode="light" onPress={myLearning} />
        <Copy mode="light" muted>
          Resume your courses, review notes and track your progress.
        </Copy>
      </View>
      <Copy kind="h2" mode="light">
        {academyChannels.find((c) => c[0] === slug)?.[1] ?? "Academy"}
      </Copy>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12 }}
      >
        {academyChannels.map(([id, name]) => (
          <Chip
            key={id}
            selected={id === slug}
            mode="light"
            label={name}
            onPress={() => onChannel(id)}
          />
        ))}
      </ScrollView>
      {Boolean(resource.data?.length) && (
        <View style={{ gap: 12, alignItems: "flex-start" }}>
          <Chip
            label={price === "all" ? "Price ▾" : price === "free" ? "Free ▾" : "Paid ▾"}
            selected={price !== "all"}
            onPress={() => setPriceOpen((value) => !value)}
          />
          {priceOpen && (
            <View style={{ flexDirection: "row", gap: 12 }}>
              {(["all", "free", "paid"] as const).map((value) => (
                <Chip
                  key={value}
                  label={value === "all" ? "All" : value === "free" ? "Free" : "Paid"}
                  selected={price === value}
                  mode="light"
                  onPress={() => {
                    setPrice(value);
                    setPriceOpen(false);
                  }}
                />
              ))}
            </View>
          )}
        </View>
      )}
      <Status resource={resource} mode="light" />
      {academyChannels
        .filter(([id]) => !slug || slug === id)
        .map(([id, name]) => (
          <Rail
            key={id}
            title={slug ? "Courses" : name}
            mode="light"
            items={courses.filter((c) => c.channel === id)}
            width={width}
            more={slug ? undefined : () => onChannel(id)}
            render={(item) => {
              const c = item as Course;
              return (
                <CatalogueCourseTile
                  api={api}
                  course={c}
                  label={c.accessModel === "free" ? "Free" : undefined}
                  width={width}
                  onPress={() => onCourse(c)}
                />
              );
            }}
          />
        ))}

      <Footer legal />
    </View>
  );
}
function NewsRows({
  news,
  width,
  section,
  more,
  open,
}: {
  news: NewsItem[];
  width: number;
  section?: string;
  more: (section: NewsItem["section"]) => void;
  open: (href: string) => void;
}) {
  return (
    <>
      {newsSections
        .filter(([id]) => !section || id === section)
        .map(([id, name]) => {
          const items = news.filter((n) => n.section === id);
          if (id === "feature" && items.length) {
            const first = items[0];
            return (
              <View key={id} style={{ gap: 24 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Copy kind="h3" mode="light">
                    News
                  </Copy>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel="More News"
                    onPress={() => more("feature")}
                  >
                    <Copy kind="nav" mode="light">
                      More
                    </Copy>
                  </Pressable>
                </View>
                <Tile
                  title={first.title}
                  label={[first.subCategory, first.date].filter(Boolean).join(" · ")}
                  uri={first.image}
                  width={width}
                  mode="light"
                  onPress={() => open(first.path)}
                />
                {items.slice(1, 5).map((item) => (
                  <Pressable
                    key={item.slug}
                    accessibilityRole="link"
                    onPress={() => open(item.path)}
                    style={{ flexDirection: "row", gap: 16 }}
                  >
                    <Picture uri={item.image} alt={item.title} ratio={16 / 9} width={128} />
                    <View style={{ flex: 1, gap: 8 }}>
                      <Copy kind="title" mode="light" lines={2}>
                        {item.title}
                      </Copy>
                      {Boolean(item.date || item.subCategory) && (
                        <Copy kind="small" mode="light" muted>
                          {[item.subCategory, item.date].filter(Boolean).join(" · ")}
                        </Copy>
                      )}
                    </View>
                  </Pressable>
                ))}
              </View>
            );
          }
          return (
            <View key={id} style={{ gap: 16 }}>
              <Rail
                title={name === "Feature" ? "News" : name}
                sponsor={id === "sport" ? "Sponsored by ShotBonus" : undefined}
                items={items}
                width={width}
                mode="light"
                more={() => more(id)}
                render={(item) => {
                  const n = item as NewsItem;
                  return (
                    <Tile
                      title={n.title}
                      label={[n.subCategory, n.date].filter(Boolean).join(" · ")}
                      uri={n.image}
                      width={width}
                      mode="light"
                      onPress={() => open(n.path)}
                    />
                  );
                }}
              />
            </View>
          );
        })}
    </>
  );
}
function News({
  api,
  width,
  query,
  initialSection,
  more,
  open,
}: {
  api: Api;
  width: number;
  query: string;
  initialSection?: NewsItem["section"];
  more: (section: NewsItem["section"]) => void;
  open: (href: string) => void;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request("/api/v1/news?limit=50", parseNews, {
          signal,
          auth: "optional",
        }),
      [api],
    ),
  );
  const [section, setSection] = useState<string | undefined>(initialSection);
  return (
    <View style={{ padding: 20, gap: 32 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {newsSections.map(([id, name]) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: id === section }}
            onPress={() => setSection(id === section ? undefined : id)}
          >
            <Copy kind="nav" mode="light">
              {name}
            </Copy>
          </Pressable>
        ))}
      </View>
      <Status resource={resource} mode="light" />
      {resource.data && (
        <NewsRows
          news={resource.data.filter((n) => n.title.toLowerCase().includes(query.toLowerCase()))}
          width={width}
          section={section}
          more={more}
          open={open}
        />
      )}
      <Footer />
    </View>
  );
}
function Home({
  api,
  width,
  open,
  onFlare,
  onMember,
}: {
  api: Api;
  width: number;
  open: (href: string) => void;
  onFlare: (slug: string, id: string) => void;
  onMember: (slug: string) => void;
}) {
  const colors = useThemeColors();
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request("/api/v1/news?limit=50", parseNews, {
          signal,
          auth: "optional",
        }),
      [api],
    ),
  );
  return (
    <HomeScreen
      api={api}
      width={width}
      open={open}
      onFlare={onFlare}
      onMember={onMember}
      footer={<Footer />}
      news={
        <View style={{ padding: 20, gap: 20 }} testID="home-news">
          <Copy kind="h2" mode="light">
            News
          </Copy>
          <Status resource={resource} mode="light" />
          {resource.data?.length
            ? resource.data.slice(0, 3).map((item, index) => (
                <Pressable
                  key={item.slug}
                  accessibilityRole="link"
                  accessibilityLabel={item.title}
                  onPress={() => open(item.path)}
                  style={{
                    gap: 12,
                    borderBottomWidth: 1,
                    borderColor: colors.border,
                    paddingBottom: 20,
                  }}
                >
                  {index === 0 && (
                    <Picture
                      uri={item.image}
                      alt={item.title}
                      width={width}
                      ratio={16 / 9}
                      rounded={false}
                    />
                  )}
                  <Copy kind="label" mode="light" muted>
                    {index === 0 ? "Latest" : "Dispatch"}
                    {item.date ? ` · ${item.date}` : ""}
                  </Copy>
                  <Copy kind={index === 0 ? "h2" : "title"} mode="light">
                    {item.title}
                  </Copy>
                </Pressable>
              ))
            : !resource.error &&
              resource.data && (
                <Copy mode="light" muted>
                  No published news is available yet.
                </Copy>
              )}
          <Action label="All news" secondary mode="light" onPress={() => open("/news")} />
        </View>
      }
    />
  );
}
function Footer({ legal = false }: { legal?: boolean }) {
  const colors = useThemeColors();
  return (
    <View
      style={{
        paddingVertical: legal ? 32 : 16,
        borderTopWidth: 1,
        borderColor: colors.border,
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 20,
      }}
    >
      {[
        ["Terms", "/legal/terms"],
        ["Privacy", "/legal/privacy"],
        ["Contact", "/contact"],
      ].map(([label, path]) => (
        <Pressable
          key={path}
          accessibilityRole="link"
          accessibilityLabel={label}
          onPress={() => openSite(path)}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Copy kind="small" muted>
            {label}
          </Copy>
        </Pressable>
      ))}
    </View>
  );
}

function FilmPlayer({
  api,
  width,
  more,
  id,
  play,
  storyIds,
  signedIn,
  signIn,
  join,
}: {
  api: Api;
  width: number;
  more: (format: "films" | "stories") => void;
  id: string;
  storyIds?: string[];
  signedIn: boolean;
  signIn: () => void;
  join: () => void;
  play: (id: string, storyIds?: string[]) => void;
}) {
  const access = useContext(NativeAccess);
  const actions = useMemo(() => createFilmActions(api, id), [api, id]);
  const actionState = useSyncExternalStore(actions.subscribe, actions.snapshot, actions.snapshot);
  useEffect(() => {
    if (signedIn && access) void actions.load();
    return () => actions.suspend();
  }, [actions, signedIn, access]);
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const page = await api.request(`/api/mobile/v1/films/${id}`, parseFilm, {
          signal,
          auth: "optional",
        });
        // A signed-out viewer passes a human check on the website before a free film plays.
        const manifest = await api
          .request(page.film.playbackPath, parseManifest, { signal, auth: "optional" })
          .catch((error: unknown) => {
            if (error instanceof AppError && error.code === "CHECK_REQUIRED") return null;
            throw error;
          });
        return { page, manifest };
      },
      [api, id],
    ),
  );
  const data = resource.data;
  const locked =
    resource.error instanceof AppError &&
    ["FORBIDDEN", "AUTH_REQUIRED"].includes(resource.error.code);
  const [failed, setFailed] = useState(false);
  const gesture = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      Boolean(storyIds?.length) && Math.abs(g.dy) > 40 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderRelease: (_, g) => {
      const index = storyIds?.indexOf(id) ?? -1;
      const next = storyIds?.[index + (g.dy < -60 ? 1 : g.dy > 60 ? -1 : 0)];
      if (next && next !== id) play(next);
    },
  });
  return (
    <View {...gesture.panHandlers} style={{ padding: 20, gap: 24 }}>
      {locked ? (
        <View style={{ gap: 16 }} testID="film-members-only">
          <Copy kind="h2">For members</Copy>
          <Copy>
            {signedIn
              ? "This plays with a TNGO membership."
              : "Sign in with your TNGO membership to watch, or join first."}
          </Copy>
          {!signedIn && <Action label="Sign in" onPress={signIn} />}
          <Action label="Join TNGO" secondary={!signedIn} onPress={join} />
        </View>
      ) : (
        <Status resource={resource} />
      )}
      {!data && <EmptyMedia width={width} ratio={storyIds?.length ? 9 / 16 : 16 / 9} />}
      {data && !data.manifest && (
        <View style={{ gap: 16 }} testID="film-watch-free">
          <Picture
            uri={siteImage(data.page.film.artworkPath)}
            alt={data.page.film.title}
            ratio={16 / 9}
            width={width}
          />
          <Copy kind="title">{data.page.film.title}</Copy>
          {!!data.page.film.description && <Copy kind="small">{data.page.film.description}</Copy>}
          <Copy>
            {signedIn
              ? "Watch it free on tngo.tv, or join TNGO to watch it here."
              : "Watch it free on tngo.tv, or sign in with your membership to watch it here."}
          </Copy>
          <Action
            label="Watch free"
            onPress={() => openInApp(data.page.film.watchPath ?? "/watch")}
          />
          {signedIn ? (
            <Action label="Join TNGO" secondary onPress={join} />
          ) : (
            <Action label="Sign in" secondary onPress={signIn} />
          )}
        </View>
      )}
      {data?.manifest && (
        <>
          <Player
            key={id}
            info={
              <View style={{ gap: 8 }}>
                {failed && (
                  <View style={{ gap: 16 }}>
                    <Copy>The film did not play. Check your connection and try again.</Copy>
                    <Action
                      label="Retry playback"
                      onPress={() => {
                        setFailed(false);
                        resource.retry();
                      }}
                    />
                  </View>
                )}
                <Copy kind="title">{data.page.film.title}</Copy>
                {!!data.page.film.description && (
                  <Copy kind="small" mode="dark" muted>
                    {data.page.film.description}
                  </Copy>
                )}
              </View>
            }
            manifest={data.manifest}
            portrait={data.page.film.row === "stories"}
            onPlay={() =>
              captureAppEvent("film_play_started", {
                film_id: id,
                brand_slug: data.page.brandSlug,
              })
            }
            onEnd={() =>
              captureAppEvent("film_watched_to_end", {
                film_id: id,
                brand_slug: data.page.brandSlug,
              })
            }
            onFail={() => setFailed(true)}
            onFlip={() => {
              void Share.share({
                message: SITE + data.page.film.watchPath,
              })
                .then((result) => {
                  if (result.action === Share.sharedAction && signedIn) void actions.change("flip");
                })
                .catch(() => {});
            }}
            flipReady={Boolean(data.page.film.watchPath)}
            actions={actionState.value}
            actionsDisabled={actionState.pending || !signedIn}
            onAction={(kind) => void actions.change(kind)}
          />
          {!signedIn && <Action label="Sign in" secondary onPress={signIn} />}
          {Boolean(actionState.error) && (
            <View style={{ gap: 16 }}>
              <Copy>
                {actionState.error instanceof AppError
                  ? errorMessage[actionState.error.code]
                  : errorMessage.UNAVAILABLE}
              </Copy>
              <Action
                label="Reload actions"
                secondary
                disabled={actionState.pending}
                onPress={() => void actions.load()}
              />
            </View>
          )}
        </>
      )}
      <Rail
        title={data?.page.film.row === "stories" ? "Stories" : "Films"}
        width={width}
        items={data?.page.upNext.filter((f) => f.row === data.page.film.row) ?? []}
        ratio={data?.page.film.row === "stories" ? 9 / 16 : 16 / 9}
        more={() => more(data?.page.film.row === "stories" ? "stories" : "films")}
        render={(item) => {
          const film = item as FilmPage["upNext"][number];
          return (
            <Tile
              title={film.title}
              uri={siteImage(film.artworkPath)}
              width={width}
              ratio={film.row === "stories" ? 9 / 16 : 16 / 9}
              onPress={() => play(film.id)}
            />
          );
        }}
      />
    </View>
  );
}
