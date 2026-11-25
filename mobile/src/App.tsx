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
  Animated,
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
} from "react-native";
import {
  NavigationContainer,
  DarkTheme,
  useNavigation,
} from "@react-navigation/native";
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
  type NativeStackNavigationProp,
} from "@react-navigation/native-stack";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { useAuth, useUser } from "@clerk/expo";
import { PostHogSurveyProvider, type PostHog } from "posthog-react-native";
import { PreparedClerkProvider } from "./auth-preparation.tsx";
import { createTransport } from "./transport.ts";
import { AppError, errorMessage } from "./contracts.ts";
import {
  parseBrand,
  parseBrands,
  parseFilm,
  parseManifest,
  type BrandPage,
  type FilmCard,
  type FlareCard,
} from "./catalogue.ts";
import { SITE, clerkPublishableKey } from "./runtime.ts";
import {
  captureAppEvent,
  flaresFlagEnabled,
  startAppAnalytics,
} from "./analytics.ts";
import { EmailSignIn, UnavailableSignIn } from "./sign-in.tsx";
import { colors } from "./theme.ts";
import {
  Action,
  EmptyMedia,
  FoundationIcon,
  SocialWordmark,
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
import { createFilmActions } from "./film-actions.ts";
import { LearnerCourseScreen, LessonScreen } from "./learning-screens.tsx";
import {
  MyLearningScreen,
  PublicCourseScreen,
  PreviewScreen,
  CatalogueCourseTile,
} from "./academy-read-screens.tsx";
import { initializeLessonFiles } from "./lesson-files.tsx";
import { HomeScreen } from "./home-screen.tsx";
import { CalendarScreen, CalendarEventScreen } from "./calendar-screens.tsx";
import { publicHref } from "./public-content.ts";
import { usePublicResource } from "./public-resource.ts";

import {
  SocialFeedScreen,
  SocialFlareScreen,
  SocialProfileScreen,
  SocialDiscoverScreen,
  SocialNotificationsScreen,
  SocialStoryScreen,
  SocialBar,
} from "./social-screens.tsx";
import { FeedbackButton } from "./native-feedback.tsx";
import { NativeAccess } from "./native-access.ts";
import { isCourseId } from "./academy-identifiers.ts";
import { NativeFlareComposer } from "./flare-composer.tsx";
import { NativeStoryComposer } from "./story-composer.tsx";

import { InviteLinks } from "./invite-links.tsx";

type Routes = {
  Home: undefined;
  Brands: undefined;
  Brand: { slug: string };
  Watch: { format?: "films" | "stories" | "flares" } | undefined;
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
const tabs = ["Home", "Watch", "Brands", "Academy", "News", "Account"] as const;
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
    PlusJakarta: require("../assets/fonts/PlusJakartaSans-Regular.ttf"),
    PlusJakartaSemi: require("../assets/fonts/PlusJakartaSans-SemiBold.ttf"),
    PlusJakartaBold: require("../assets/fonts/PlusJakartaSans-Bold.ttf"),
    PlusJakartaMedium: require("../assets/fonts/PlusJakartaSans-Medium.ttf"),
  });
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      {clerkPublishableKey() ? (
        <PreparedClerkProvider>
          <SignedApp />
        </PreparedClerkProvider>
      ) : (
        <PhoneApp
          token={anonymousToken}
          signedIn={false}
          clerkReady={false}
          signOut={async () => {}}
        />
      )}
    </SafeAreaProvider>
  );
}
function SignedApp() {
  const { getToken, isSignedIn, signOut, userId } = useAuth();
  const { user } = useUser();
  const token = useCallback(() => getToken(), [getToken]);
  return (
    <PhoneApp
      key={userId ?? "signed-out"}
      token={token}
      signedIn={Boolean(isSignedIn)}
      clerkReady
      profile={{
        name: user?.fullName ?? "",
        email: user?.primaryEmailAddress?.emailAddress ?? "",
      }}
      signOut={() => signOut()}
    />
  );
}
function PhoneApp({
  token,
  signedIn,
  clerkReady,
  signOut,
  profile,
}: {
  token: () => Promise<string | null>;
  signedIn: boolean;
  clerkReady: boolean;
  signOut: () => Promise<void>;
  profile?: { name: string; email: string };
}) {
  const api = useMemo(() => createTransport(SITE, token), [token]);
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
  const width =
    Platform.OS === "web" ? Math.min(dimensions.width, 390) : dimensions.width;
  const props = {
    api,
    width,
    signedIn,
    clerkReady,
    profile,
    signOut: async () => {
      api.clear();
      await signOut();
    },
  };
  const navigation = (
    <View
      style={{ flex: 1, backgroundColor: colors.deep, alignItems: "center" }}
    >
      <View style={{ flex: 1, width }}>
        <InviteLinks>
          <NavigationContainer theme={theme}>
            <Stack.Navigator screenOptions={{ headerShown: false }}>
              {tabs.map((name) => (
                <Stack.Screen key={name} name={name}>
                  {(screen) => <Page {...screen} {...props} />}
                </Stack.Screen>
              ))}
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
              <Stack.Screen name="AcademyChannel">
                {(screen) => <Page {...screen} {...props} />}
              </Stack.Screen>
              <Stack.Screen name="Player">
                {(screen) => <Page {...screen} {...props} />}
              </Stack.Screen>
              <Stack.Screen name="SignIn">
                {(screen) => <Page {...screen} {...props} />}
              </Stack.Screen>
              {(["PublicCourse", "MyLearning", "Preview"] as const).map(
                (name) => (
                  <Stack.Screen key={name} name={name}>
                    {(screen) => <Page {...screen} {...props} />}
                  </Stack.Screen>
                ),
              )}
              <Stack.Screen name="LearnerCourse">
                {(screen) => <Page {...screen} {...props} />}
              </Stack.Screen>
              <Stack.Screen name="Lesson">
                {(screen) => <Page {...screen} {...props} />}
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
  );
  return analytics ? (
    <PostHogSurveyProvider client={analytics}>
      {navigation}
    </PostHogSurveyProvider>
  ) : (
    navigation
  );
}
function Status({
  resource,
  mode = "dark",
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
  width,
  signedIn,
  clerkReady,
  signOut,
  profile,
}: Props & {
  api: Api;
  width: number;
  signedIn: boolean;
  clerkReady: boolean;
  signOut: () => Promise<void>;
  profile?: { name: string; email: string };
}) {
  const mode: Mode = [
    "Home",
    "Academy",
    "AcademyChannel",
    "LearnerCourse",
    "PublicCourse",
    "MyLearning",
    "News",
    "Calendar",
    "CalendarEvent",
  ].includes(route.name)
    ? "light"
    : "dark";
  const active =
    route.name === "Brand"
      ? "Brands"
      : [
            "AcademyChannel",
            "LearnerCourse",
            "PublicCourse",
            "MyLearning",
            "Preview",
            "Lesson",
          ].includes(route.name)
        ? "Academy"
        : route.name === "Player"
          ? "Watch"
          : route.name === "SignIn"
            ? "Account"
            : ["Calendar", "CalendarEvent"].includes(route.name)
              ? "Home"
              : route.name;
  const social = route.name.startsWith("Social");
  const socialNavigation = {
    createStory: () => navigation.navigate("SocialStoryCreate"),
    messages: (peerId?: string, flareId?: string) => flareId ? navigation.push("SocialMessages", { peerId, flareId }) : navigation.navigate("SocialMessages", { peerId, flareId }),
    feed: () => navigation.navigate("SocialFeed"),
    bunker: () => navigation.navigate("SocialBunker"),
    create: () => navigation.navigate("SocialCreate"),
    editDraft: (id: string) =>
      navigation.navigate("SocialCreate", { draftId: id }),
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
  };
  const safeInsets = useSafeAreaInsets();
  const feedbackPath =
    route.name === "Home"
      ? "/"
      : route.name === "Brand"
        ? `/brands/${(route.params as Routes["Brand"]).slug}`
        : route.name === "SocialFlare"
          ? `/social/flares/${(route.params as Routes["SocialFlare"]).id}`
          : route.name === "SocialCreate"
            ? "/social/create"
            : route.name.startsWith("Social")
              ? "/social"
              : route.name === "Lesson"
                ? `/academy/learn/${(route.params as Routes["Lesson"]).courseId}`
                : route.name === "Player"
                  ? `/watch/films/${(route.params as Routes["Player"]).id}`
                  : route.name.startsWith("Academy") ||
                      route.name === "MyLearning"
                    ? "/academy"
                    : route.name === "Brands"
                      ? "/brands"
                      : route.name === "News"
                        ? "/news"
                        : "/account";
  const screenHeight =
    useWindowDimensions().height - safeInsets.top - safeInsets.bottom;
  const [search, setSearch] = useState(false);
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
    if (
      path === "/social" ||
      (path === "/watch" && url.searchParams.get("format") === "flares")
    )
      navigation.navigate("SocialFeed");
    else if (path === "/") navigation.navigate("Home");
    else if (path === "/brands") navigation.navigate("Brands");
    else if (/^\/brands\/[a-z0-9-]+$/.test(path))
      navigation.navigate("Brand", { slug: path.split("/")[2] });
    else if (path === "/academy/my-learning")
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
  return (
    <>
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.deep }}
        edges={["top", "bottom"]}
      >
        <View
          style={{
            height: 64,
            paddingHorizontal: 20,
            backgroundColor: colors.deep,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={navigation.canGoBack() ? "Back" : "Home"}
            onPress={() =>
              navigation.canGoBack()
                ? navigation.goBack()
                : navigation.navigate("Home")
            }
          >
            {social ? <SocialWordmark /> : <Mark />}
          </Pressable>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            {signedIn && (
              <FeedbackButton api={api} path={feedbackPath} width={width} />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Search"
              onPress={() =>
                social
                  ? navigation.navigate("SocialDiscover")
                  : setSearch((s) => !s)
              }
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <FoundationIcon name="Search" />
            </Pressable>
          </View>
        </View>
        {["Account", "SignIn", "Watch", "Player"].includes(route.name) && (
          <View
            style={{
              height: 61,
              backgroundColor: colors.deep,
              paddingHorizontal: 20,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            {tabs
              .filter((name) => name !== "Account")
              .map((name) => (
                <Pressable
                  key={name}
                  accessibilityRole="tab"
                  accessibilityLabel={name}
                  accessibilityState={{ selected: active === name }}
                  onPress={() => navigation.navigate(name)}
                  style={{
                    alignItems: "center",
                    gap: 8,
                    minHeight: 44,
                    justifyContent: "center",
                  }}
                >
                  <Copy
                    kind="nav"
                    muted={active !== name}
                    style={{ fontFamily: "PlusJakartaSemi" }}
                  >
                    {name}
                  </Copy>
                  <View
                    style={{
                      width: 24,
                      height: 3,
                      borderRadius: 2,
                      backgroundColor:
                        active === name ? colors.accent : "transparent",
                    }}
                  />
                </Pressable>
              ))}
          </View>
        )}
        {search && (
          <TextInput
            accessibilityLabel="Search this screen"
            value={query}
            onChangeText={setQuery}
            autoFocus
            style={{
              backgroundColor: palette[mode].panel,
              color: palette[mode].text,
              margin: 20,
              padding: 12,
              fontFamily: "PlusJakarta",
              fontSize: 16,
            }}
          />
        )}
        <ScrollView
          style={{ flex: 1, backgroundColor: palette[mode].page }}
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
              key={
                (route.params as Routes["SocialDiscover"])?.mode ?? "discover"
              }
              api={api}
              navigate={socialNavigation}
              initialMode={(route.params as Routes["SocialDiscover"])?.mode}
            />
          )}
          {route.name === "SocialNotifications" && (
            <SocialNotificationsScreen api={api} navigate={socialNavigation} />
          )}
          {route.name === "SocialMessages" && <MessagesScreen key={(route.params as Routes["SocialMessages"])?.peerId ?? "inbox"} api={api} width={width-40} peerId={(route.params as Routes["SocialMessages"])?.peerId} sharedFlareId={(route.params as Routes["SocialMessages"])?.flareId} open={socialNavigation.messages} profile={socialNavigation.profile} flare={socialNavigation.flare}/>}
          {route.name === "SocialStory" && (
            <SocialStoryScreen
              key={(route.params as Routes["SocialStory"]).id}
              api={api}
              id={(route.params as Routes["SocialStory"]).id}
            />
          )}
          {route.name === "SocialStoryCreate" && <NativeStoryComposer api={api} width={width-40} cancel={socialNavigation.feed} done={id => navigation.replace("SocialStory", { id })}/>}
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
              play={(id, storyIds) =>
                navigation.navigate("Player", { id, storyIds })
              }
            />
          )}
          {route.name === "Home" && (
            <Home api={api} width={width - 40} open={openPublic} />
          )}
          {route.name === "Watch" && (
            <Watch
              key={(route.params as Routes["Watch"])?.format ?? "all"}
              api={api}
              width={width - 40}
              query={query}
              initialRow={(route.params as Routes["Watch"])?.format}
              play={(id, storyIds) =>
                navigation.navigate("Player", { id, storyIds })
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
              onChannel={(slug) =>
                navigation.navigate("AcademyChannel", { slug })
              }
              onCourse={(course) =>
                navigation.navigate("PublicCourse", {
                  id: course.id,
                  slug: course.slug,
                })
              }
              myLearning={() =>
                navigation.navigate(signedIn ? "MyLearning" : "SignIn")
              }
            />
          )}
          {route.name === "MyLearning" && (
            <MyLearningScreen
              api={api}
              width={width - 40}
              footer={<Footer legal />}
              signIn={() => navigation.navigate("SignIn")}
              onCourse={(id, slug) =>
                navigation.navigate("LearnerCourse", { id, slug })
              }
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
              onCourse={(id, slug) =>
                navigation.navigate("PublicCourse", { id, slug })
              }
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
                navigation.navigate(
                  "PublicCourse",
                  route.params as Routes["LearnerCourse"],
                )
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
            (clerkReady ? (
              <EmailSignIn onDone={() => navigation.navigate("Home")} />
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
              {signedIn && profile && (
                <View style={{ gap: 16 }} testID="account-profile">
                  {Boolean(profile.name) && (
                    <Copy kind="h3">{profile.name}</Copy>
                  )}
                  {Boolean(profile.email) && (
                    <Copy kind="small">{profile.email}</Copy>
                  )}
                </View>
              )}
              <Action
                label="Feed"
                secondary
                onPress={() =>
                  navigation.navigate(signedIn ? "SocialFeed" : "SignIn")
                }
              />
              <Action
                label="My learning"
                onPress={() =>
                  navigation.navigate(signedIn ? "MyLearning" : "SignIn")
                }
              />
              {signedIn ? (
                <Action
                  label="Sign out"
                  raised
                  onPress={() => void signOut()}
                />
              ) : (
                <Action
                  label="Sign in"
                  onPress={() => navigation.navigate("SignIn")}
                />
              )}
            </View>
          )}
        </ScrollView>
        {social ? (
          <SocialBar
            active={
              route.name === "SocialCreate"
                ? "New Flare"
                : route.name === "SocialDiscover"
                  ? "Discover"
                  : route.name === "SocialNotifications"
                    ? "Notifications"
                    : route.name === "SocialProfile"
                      ? "Profile"
                      : "Feed"
            }
            go={(name) => {
              if (name === "New Flare") navigation.navigate("SocialCreate");
              else if (name === "Discover")
                navigation.navigate("SocialDiscover");
              else if (name === "Notifications")
                navigation.navigate("SocialNotifications");
              else if (name === "Profile") navigation.navigate("SocialProfile");
              else navigation.navigate("SocialFeed");
            }}
          />
        ) : (
          <View
            style={{
              height: 76,
              paddingHorizontal: 20,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: colors.deep,
            }}
          >
            {tabs.map((name) => (
              <Pressable
                key={name}
                onPress={() => navigation.navigate(name)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active === name }}
                accessibilityLabel={name}
                style={{
                  minHeight: 44,
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <FoundationIcon name={name} selected={active === name} />
                <Copy
                  kind="small"
                  style={{
                    color: active === name ? colors.accent : colors.muted,
                  }}
                >
                  {name}
                </Copy>
              </Pressable>
            ))}
          </View>
        )}
      </SafeAreaView>
    </>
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
  const brands = (resource.data ?? []).filter((b) =>
    b.name.toLowerCase().includes(query.toLowerCase()),
  );
  const scroll = useRef<ScrollView>(null);
  const [offset] = useState(() => new Animated.Value(0));
  const [index, setIndex] = useState(0);
  const cardWidth = Math.min(300, width - 90);
  const stride = cardWidth + 24;
  return (
    <View>
      <View style={{ padding: 20, paddingTop: 32 }}>
        <Copy kind="h2">Brands</Copy>
        <Status resource={resource} />
      </View>
      {brands.length > 0 && (
        <View style={{ height: 340 }}>
          <Animated.ScrollView
            ref={scroll}
            horizontal
            snapToInterval={stride}
            disableIntervalMomentum
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: (width - cardWidth) / 2,
              gap: 24,
              alignItems: "center",
            }}
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { x: offset } } }],
              { useNativeDriver: Platform.OS !== "web" },
            )}
            scrollEventThrottle={16}
            onMomentumScrollEnd={(e) =>
              setIndex(Math.round(e.nativeEvent.contentOffset.x / stride))
            }
          >
            {brands.map((brand, i) => (
              <Animated.View
                key={brand.slug}
                style={{
                  width: cardWidth,
                  transform: [
                    { perspective: 700 },
                    {
                      rotateY: offset.interpolate({
                        inputRange: [
                          (i - 1) * stride,
                          i * stride,
                          (i + 1) * stride,
                        ],
                        outputRange: ["-32deg", "0deg", "32deg"],
                        extrapolate: "clamp",
                      }),
                    },
                    {
                      scale: offset.interpolate({
                        inputRange: [
                          (i - 1) * stride,
                          i * stride,
                          (i + 1) * stride,
                        ],
                        outputRange: [0.88, 1, 0.88],
                        extrapolate: "clamp",
                      }),
                    },
                  ],
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={brand.name}
                  onPress={() => onBrand(brand.slug)}
                  style={{ gap: 12, alignItems: "center" }}
                >
                  <View
                    style={{
                      width: cardWidth,
                      aspectRatio: 16 / 9,
                      borderRadius: 10,
                      backgroundColor: colors.panel,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {brand.logo && (
                      <Image
                        source={{ uri: brand.logo }}
                        accessibilityLabel={brand.name}
                        resizeMode="contain"
                        style={{ width: 120, height: 40 }}
                      />
                    )}
                  </View>
                  <Copy kind="title" lines={2}>
                    {brand.name}
                  </Copy>
                </Pressable>
              </Animated.View>
            ))}
          </Animated.ScrollView>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 24,
              height: 60,
            }}
          >
            <Pressable
              accessibilityLabel="Previous brand"
              accessibilityRole="button"
              disabled={index <= 0}
              onPress={() => {
                const n = Math.max(0, index - 1);
                setIndex(n);
                scroll.current?.scrollTo({ x: n * stride, animated: true });
              }}
            >
              <Copy>‹</Copy>
            </Pressable>
            <View
              style={{ width: 160, height: 2, backgroundColor: colors.border }}
            >
              <View
                style={{
                  width: 160 / brands.length,
                  height: 2,
                  backgroundColor: colors.accent,
                  marginLeft:
                    (Math.min(index, brands.length - 1) * 160) / brands.length,
                }}
              />
            </View>
            <Pressable
              accessibilityLabel="Next brand"
              accessibilityRole="button"
              disabled={index >= brands.length - 1}
              onPress={() => {
                const n = Math.min(brands.length - 1, index + 1);
                setIndex(n);
                scroll.current?.scrollTo({ x: n * stride, animated: true });
              }}
            >
              <Copy>›</Copy>
            </Pressable>
          </View>
        </View>
      )}
      {brands.length > 0 && (
        <View style={{ padding: 20, gap: 24 }}>
          <Copy kind="h3">Brands</Copy>
          {brands.map((b) => (
            <Pressable
              key={b.slug}
              accessibilityRole="button"
              onPress={() => onBrand(b.slug)}
              style={{
                flexDirection: "row",
                minHeight: 72,
                alignItems: "center",
                gap: 16,
                padding: 16,
                backgroundColor: colors.panel,
                borderRadius: 12,
              }}
            >
              {b.logo && (
                <Image
                  source={{ uri: b.logo }}
                  resizeMode="contain"
                  style={{ width: 96, height: 32 }}
                />
              )}
              <Copy kind="title" lines={2} style={{ flex: 1 }}>
                {b.name}
              </Copy>
              <Copy>›</Copy>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
function Brand({
  api,
  slug,
  width,
  play,
}: {
  api: Api;
  slug: string;
  width: number;
  play: (id: string, storyIds?: string[]) => void;
}) {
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
  return (
    <View>
      <View style={{ padding: 20 }}>
        <Status resource={resource} />
      </View>
      <>
        <View
          style={{
            width,
            height: (width * 16) / 9,
            backgroundColor: colors.panel,
            justifyContent: "flex-end",
          }}
        >
          <View style={{ position: "absolute", top: 0 }}>
            <Picture
              uri={channel?.mobileBanner ?? null}
              alt={channel?.mobileBannerAlt ?? ""}
              width={width}
              ratio={9 / 16}
              rounded={false}
            />
          </View>
          <View style={{ padding: 20, gap: 16 }}>
            <View
              style={{ flexDirection: "row", gap: 16, alignItems: "center" }}
            >
              {channel?.logo && (
                <Image
                  source={{ uri: channel.logo }}
                  resizeMode="contain"
                  style={{ width: 48, height: 48 }}
                />
              )}
              {page && (
                <Copy kind="h2" style={{ flex: 1 }}>
                  {page.name}
                </Copy>
              )}
            </View>
            {!!page?.films.length && (
              <Action label="Play" onPress={() => play(page.films[0].id)} />
            )}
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
                <EmptyMedia
                  width={width - 40}
                  ratio={(width - 40) / 144}
                  rounded={false}
                />
                <View style={{ position: "absolute", left: 24, top: 24 }}>
                  <Copy kind="small">About</Copy>
                </View>
              </>
            )}
          </View>
          <Copy kind="h3">Links &amp; contact</Copy>
          <Action
            secondary
            label="Contact"
            onPress={() => openSite(`/brands/${slug}`)}
          />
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
}: {
  page: Pick<BrandPage, "films" | "stories" | "flares">;
  width: number;
  play: (id: string, storyIds?: string[]) => void;
}) {
  return (
    <>
      {(["films", "stories"] as const).map((row) => (
        <Rail
          key={row}
          title={row === "films" ? "Films" : "Stories"}
          ratio={row === "films" ? 16 / 9 : 9 / 16}
          items={page[row]}
          width={width}
          render={(item) => {
            const f = item as FilmCard;
            return (
              <Tile
                title={f.title}
                uri={siteImage(f.artworkPath)}
                width={width}
                ratio={row === "films" ? 16 / 9 : 9 / 16}
                onPress={() =>
                  play(
                    f.id,
                    row === "stories"
                      ? page.stories.map((story) => story.id)
                      : undefined,
                  )
                }
              />
            );
          }}
        />
      ))}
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
              onPress={() =>
                void Share.share({ message: SITE + f.imagePath })
              }
            />
          );
        }}
      />
    </>
  );
}
function Watch({
  api,
  width,
  query,
  play,
  initialRow,
}: {
  api: Api;
  width: number;
  query: string;
  play: (id: string, storyIds?: string[]) => void;
  initialRow?: "films" | "stories" | "flares";
}) {
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const brands = await api.request(
          "/api/mobile/v1/catalogue",
          parseBrands,
          { signal, auth: "optional" },
        );
        const pages = await Promise.all(
          brands.map((b) =>
            api.request(`/api/mobile/v1/brands/${b.slug}`, parseBrand, {
              signal,
              auth: "optional",
            }),
          ),
        );
        return {
          films: pages.flatMap((p) => p.films),
          stories: pages.flatMap((p) => p.stories),
          flares: pages.flatMap((p) => p.flares),
        };
      },
      [api],
    ),
  );
  const [row, setRow] = useState<"films" | "stories" | "flares" | null>(
    initialRow ?? null,
  );
  const data = resource.data ?? { films: [], stories: [], flares: [] };
  return (
    <View style={{ padding: 20, gap: 32 }}>
      <Copy kind="h2">Watch</Copy>
      <View style={{ flexDirection: "row", gap: 24 }}>
        {(["films", "stories", "flares"] as const).map((r) => (
          <Pressable
            key={r}
            onPress={() => setRow(row === r ? null : r)}
            accessibilityRole="tab"
            accessibilityState={{ selected: row === r }}
          >
            <Copy
              kind="nav"
              style={{ color: row === r ? colors.accent : colors.text }}
            >
              {r[0].toUpperCase() + r.slice(1)}
            </Copy>
          </Pressable>
        ))}
      </View>
      <Status resource={resource} />
      {data && (
        <MediaRows
          width={width}
          play={play}
          page={{
            films:
              row && row !== "films"
                ? []
                : data.films.filter((f) =>
                    f.title.toLowerCase().includes(query.toLowerCase()),
                  ),
            stories:
              row && row !== "stories"
                ? []
                : data.stories.filter((f) =>
                    f.title.toLowerCase().includes(query.toLowerCase()),
                  ),
            flares:
              row && row !== "flares"
                ? []
                : data.flares.filter((f) =>
                    f.title.toLowerCase().includes(query.toLowerCase()),
                  ),
          }}
        />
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
  const resource = usePublicResource(
    useCallback(
      (signal) => api.request('/api/mobile/v1/catalogue', parseCourses, { signal, auth: 'optional' }),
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
    <View style={{ padding: 20, paddingTop: 32, gap: 32 }}>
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
            label={
              price === "all"
                ? "Price ▾"
                : price === "free"
                  ? "Free ▾"
                  : "Paid ▾"
            }
            selected={price !== "all"}
            onPress={() => setPriceOpen((value) => !value)}
          />
          {priceOpen && (
            <View style={{ flexDirection: "row", gap: 12 }}>
              {(["all", "free", "paid"] as const).map((value) => (
                <Chip
                  key={value}
                  label={
                    value === "all" ? "All" : value === "free" ? "Free" : "Paid"
                  }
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
      <Action label="My learning" secondary mode="light" onPress={myLearning} />
      <Action
        label="Teach on TNGO"
        mode="light"
        onPress={() => openSite("/academy/teach")}
      />
      <Footer legal />
    </View>
  );
}
function NewsRows({
  news,
  width,
  section,
  more,
}: {
  news: NewsItem[];
  width: number;
  section?: string;
  more: (section: NewsItem["section"]) => void;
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
                  label={[first.subCategory, first.date]
                    .filter(Boolean)
                    .join(" · ")}
                  uri={first.image}
                  width={width}
                  mode="light"
                  onPress={() => openSite(first.path)}
                />
                {items.slice(1, 5).map((item) => (
                  <Pressable
                    key={item.slug}
                    accessibilityRole="link"
                    onPress={() => openSite(item.path)}
                    style={{ flexDirection: "row", gap: 16 }}
                  >
                    <Picture
                      uri={item.image}
                      alt={item.title}
                      ratio={16 / 9}
                      width={128}
                    />
                    <View style={{ flex: 1, gap: 8 }}>
                      <Copy kind="title" mode="light" lines={2}>
                        {item.title}
                      </Copy>
                      {Boolean(item.date || item.subCategory) && (
                        <Copy kind="small" mode="light" muted>
                          {[item.subCategory, item.date]
                            .filter(Boolean)
                            .join(" · ")}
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
                      label={[n.subCategory, n.date]
                        .filter(Boolean)
                        .join(" · ")}
                      uri={n.image}
                      width={width}
                      mode="light"
                      onPress={() => openSite(n.path)}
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
}: {
  api: Api;
  width: number;
  query: string;
  initialSection?: NewsItem["section"];
  more: (section: NewsItem["section"]) => void;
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
          news={resource.data.filter((n) =>
            n.title.toLowerCase().includes(query.toLowerCase()),
          )}
          width={width}
          section={section}
          more={more}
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
}: {
  api: Api;
  width: number;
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
  return (
    <HomeScreen
      api={api}
      width={width}
      open={open}
      footer={<Footer />}
      news={
        <View style={{ padding: 20, paddingVertical: 56, gap: 32 }}>
          <Status resource={resource} mode="light" />
          <NewsRows
            news={resource.data ?? []}
            width={width}
            more={(section) => open(`/news#${section}`)}
          />
        </View>
      }
    />
  );
}
function Footer({ legal = false }: { legal?: boolean }) {
  const navigation = useNavigation<NativeStackNavigationProp<Routes>>();
  return (
    <View
      style={{
        marginHorizontal: -20,
        paddingHorizontal: 20,
        paddingVertical: legal ? 40 : 20,
        backgroundColor: legal ? colors.deep : colors.page,
      }}
    >
      {legal ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
          {[
            ["Terms", "/terms"],
            ["Privacy", "/privacy"],
            ["Contact", "/contact"],
          ].map(([label, path]) => (
            <React.Fragment key={path}>
              <Pressable
                accessibilityRole="link"
                onPress={() => openSite(path)}
              >
                <Copy kind="small" muted>
                  {label}
                </Copy>
              </Pressable>
              <Copy kind="small" muted>
                ·
              </Copy>
            </React.Fragment>
          ))}
          <Copy kind="small" muted>
            © TNGO
          </Copy>
        </View>
      ) : (
        <View style={{ gap: 24, alignItems: "flex-start" }}>
          {tabs
            .filter((name) => name !== "Account")
            .map((name) => (
              <Pressable
                key={name}
                accessibilityRole="link"
                onPress={() => navigation.navigate(name)}
              >
                <Copy kind="nav" muted>
                  {name}
                </Copy>
              </Pressable>
            ))}
        </View>
      )}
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
}: {
  api: Api;
  width: number;
  more: (format: "films" | "stories") => void;
  id: string;
  storyIds?: string[];
  signedIn: boolean;
  signIn: () => void;
  play: (id: string, storyIds?: string[]) => void;
}) {
  const access = useContext(NativeAccess);
  const actions = useMemo(() => createFilmActions(api, id), [api, id]);
  const actionState = useSyncExternalStore(
    actions.subscribe,
    actions.snapshot,
    actions.snapshot,
  );
  useEffect(() => {
    if (signedIn && access) void actions.load();
    return () => actions.suspend();
  }, [actions, signedIn, access]);
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const page = await api.request(
          `/api/mobile/v1/films/${id}`,
          parseFilm,
          { signal, auth: "optional" },
        );
        const manifest = await api.request(
          page.film.playbackPath,
          parseManifest,
          { signal, auth: "optional" },
        );
        return { page, manifest };
      },
      [api, id],
    ),
  );
  const data = resource.data;
  const [failed, setFailed] = useState(false);
  const gesture = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      Boolean(storyIds?.length) &&
      Math.abs(g.dy) > 40 &&
      Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderRelease: (_, g) => {
      const index = storyIds?.indexOf(id) ?? -1;
      const next = storyIds?.[index + (g.dy < -60 ? 1 : g.dy > 60 ? -1 : 0)];
      if (next && next !== id) play(next);
    },
  });
  return (
    <View {...gesture.panHandlers} style={{ padding: 20, gap: 24 }}>
      <Status resource={resource} />
      {!data && (
        <EmptyMedia width={width} ratio={storyIds?.length ? 9 / 16 : 16 / 9} />
      )}
      {data && (
        <>
          <Player
            key={id}
            info={
              <View style={{ gap: 8 }}>
                <Copy kind="title">{data.page.film.title}</Copy>
                {!!data.page.film.description && (
                  <Copy kind="small" muted>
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
                  if (result.action === Share.sharedAction && signedIn)
                    void actions.change("flip");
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
          {failed && (
            <Action
              label="Retry playback"
              onPress={() => {
                setFailed(false);
                resource.retry();
              }}
            />
          )}
        </>
      )}
      <Rail
        title={data?.page.film.row === "stories" ? "Stories" : "Films"}
        width={width}
        items={
          data?.page.upNext.filter((f) => f.row === data.page.film.row) ?? []
        }
        ratio={data?.page.film.row === "stories" ? 9 / 16 : 16 / 9}
        more={() =>
          more(data?.page.film.row === "stories" ? "stories" : "films")
        }
        render={(item) => {
          const film = item as {
            id: string;
            title: string;
            row: "films" | "stories";
          };
          return (
            <Tile
              title={film.title}
              uri={null}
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
