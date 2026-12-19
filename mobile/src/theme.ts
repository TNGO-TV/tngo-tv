import { createContext, useContext } from "react";
import { StyleSheet } from "react-native";

export type ThemeMode = "light" | "dark";
export type ThemePreference = ThemeMode | "system";
/**
 * Brand tokens. Lime #C6D92C is a fill or a dark-surface accent only: on light surfaces text uses
 * olive #4B5700 (7.3:1 on #F6F7F4). Ink on lime is #0B0D0C (12.4:1). Cinema Black bars are #0B0D0C
 * with #9BA59E idle (7.7:1) and #C6D92C active (12.4:1) navigation.
 */
export const themeColors = {
  light: {
    page: "#F6F7F4",
    deep: "#000000",
    panel: "#FFFFFF",
    raised: "#EEF0EB",
    accent: "#C6D92C",
    text: "#111412",
    body: "#2E3430",
    muted: "#5C655F",
    border: "#DFE3DC",
    placeholder: "#EEF0EB",
    subdued: "#5C655F",
    olive: "#4B5700",
    tint: "#F1F6D4",
    cinema: "#0B0D0C",
    navIdle: "#9BA59E",
    onAccent: "#0B0D0C",
  },
  dark: {
    page: "#0B0D0C",
    deep: "#000000",
    panel: "#141715",
    raised: "#262C28",
    accent: "#C6D92C",
    text: "#F4F5EF",
    body: "#F4F5EF",
    muted: "#BBC3BC",
    border: "#262C28",
    placeholder: "#262C28",
    subdued: "#BBC3BC",
    olive: "#C6D92C",
    tint: "#262C28",
    cinema: "#0B0D0C",
    navIdle: "#9BA59E",
    onAccent: "#0B0D0C",
  },
};
// Legacy screens retain their dark tokens until their lane adopts useThemeColors.
export const colors = themeColors.dark;
export const ThemeModeContext = createContext<ThemeMode>("light");
export function useThemeMode() {
  return useContext(ThemeModeContext);
}
export function useThemeColors() {
  return themeColors[useThemeMode()];
}
export function resolveTheme(
  preference: ThemePreference,
  system: string | null | undefined,
): ThemeMode {
  return preference === "system" ? (system === "dark" ? "dark" : "light") : preference;
}

export const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, paddingBottom: 48, backgroundColor: colors.page },
  heading: { color: colors.text, fontFamily: "InterSemi", fontSize: 28 },
  label: { color: colors.accent, fontFamily: "InterSemi", fontSize: 12, letterSpacing: 1.4 },
  text: { color: colors.muted, fontFamily: "Inter", fontSize: 16, lineHeight: 24 },
  title: { color: colors.text, fontFamily: "InterSemi", fontSize: 18 },
  card: {
    padding: 16,
    gap: 12,
    backgroundColor: colors.panel,
    borderRadius: 0,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { gap: 12 },
  posterFilm: { width: 220, aspectRatio: 16 / 9, borderRadius: 0, backgroundColor: colors.deep },
  posterStory: { width: 140, aspectRatio: 9 / 16, borderRadius: 0, backgroundColor: colors.deep },
  posterFlare: { width: 160, aspectRatio: 4 / 5, borderRadius: 0, backgroundColor: colors.deep },
  videoFilm: { width: "100%", aspectRatio: 16 / 9, backgroundColor: colors.deep },
  videoStory: { width: "100%", aspectRatio: 9 / 16, backgroundColor: colors.deep },
  controls: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  control: { minWidth: 64, alignItems: "center", gap: 4 },
  icon: { color: colors.text, fontSize: 22 },
  word: { color: colors.text, fontFamily: "Inter", fontSize: 12 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    padding: 12,
    fontFamily: "Inter",
    fontSize: 16,
  },
  mark: { width: 36, height: 36 },
});
