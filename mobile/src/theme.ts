import { createContext, useContext } from "react";
import { StyleSheet } from "react-native";

export type ThemeMode = "light" | "dark";
export type ThemePreference = ThemeMode | "system";
/**
 * Brand tokens, limited to the TNGO palette and transparencies of it. Lime #C6D92C is a fill, a bar
 * or an accent on dark surfaces; it is never text on a light one. `mark` colors small icons and
 * selected states: ink on light surfaces, lime on dark ones.
 */
export const themeColors = {
  light: {
    page: "#F6F7F8",
    deep: "#0E1012",
    panel: "#FFFFFF",
    raised: "rgba(17,19,21,0.06)",
    accent: "#C6D92C",
    text: "#111315",
    body: "#333333",
    muted: "#626870",
    border: "rgba(17,19,21,0.14)",
    placeholder: "rgba(17,19,21,0.06)",
    subdued: "#626870",
    mark: "#111315",
    tint: "#FFFFFF",
    cinema: "#0E1012",
    navIdle: "rgba(255,255,255,0.7)",
    onAccent: "#111315",
  },
  dark: {
    page: "#0E1012",
    deep: "#0E1012",
    panel: "#111315",
    raised: "rgba(255,255,255,0.1)",
    accent: "#C6D92C",
    text: "#FFFFFF",
    body: "#F6F7F8",
    muted: "rgba(255,255,255,0.74)",
    border: "rgba(255,255,255,0.16)",
    placeholder: "rgba(255,255,255,0.1)",
    subdued: "rgba(255,255,255,0.74)",
    mark: "#C6D92C",
    tint: "rgba(255,255,255,0.1)",
    cinema: "#0E1012",
    navIdle: "rgba(255,255,255,0.7)",
    onAccent: "#111315",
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
  heading: { color: colors.text, fontFamily: "BarlowSemi", fontSize: 28 },
  label: { color: colors.accent, fontFamily: "BarlowSemi", fontSize: 12, letterSpacing: 1.4 },
  text: { color: colors.muted, fontFamily: "Barlow", fontSize: 16, lineHeight: 24 },
  title: { color: colors.text, fontFamily: "BarlowSemi", fontSize: 18 },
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
  word: { color: colors.text, fontFamily: "Barlow", fontSize: 12 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    padding: 12,
    fontFamily: "Barlow",
    fontSize: 16,
  },
  mark: { width: 36, height: 36 },
});
