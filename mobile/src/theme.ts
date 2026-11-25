import { StyleSheet } from "react-native";

export const colors = {
  page: "#0B0D0C",
  deep: "#050605",
  panel: "#151816",
  raised: "#1E221F",
  accent: "#C5DA20",
  text: "#F4F5EF",
  muted: "#A5ADA5",
  border: "#303630",
  placeholder: "#2A2E2B",
  subdued: "#707A72",
};

export const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, paddingBottom: 48, backgroundColor: colors.page },
  heading: { color: colors.text, fontFamily: "PlusJakartaSemi", fontSize: 28 },
  label: { color: colors.accent, fontFamily: "PlusJakartaSemi", fontSize: 12, letterSpacing: 1.4 },
  text: { color: colors.muted, fontFamily: "PlusJakarta", fontSize: 16, lineHeight: 24 },
  title: { color: colors.text, fontFamily: "PlusJakartaSemi", fontSize: 18 },
  card: { padding: 16, gap: 12, backgroundColor: colors.panel, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  row: { gap: 12 },
  posterFilm: { width: 220, aspectRatio: 16 / 9, borderRadius: 8, backgroundColor: colors.deep },
  posterStory: { width: 140, aspectRatio: 9 / 16, borderRadius: 8, backgroundColor: colors.deep },
  posterFlare: { width: 160, aspectRatio: 4 / 5, borderRadius: 8, backgroundColor: colors.deep },
  videoFilm: { width: "100%", aspectRatio: 16 / 9, backgroundColor: colors.deep },
  videoStory: { width: "100%", aspectRatio: 9 / 16, backgroundColor: colors.deep },
  controls: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  control: { minWidth: 64, alignItems: "center", gap: 4 },
  icon: { color: colors.text, fontSize: 22 },
  word: { color: colors.text, fontFamily: "PlusJakarta", fontSize: 12 },
  input: { borderWidth: 1, borderColor: colors.border, color: colors.text, padding: 12, fontFamily: "PlusJakarta", fontSize: 16 },
  mark: { width: 36, height: 36 },
});
