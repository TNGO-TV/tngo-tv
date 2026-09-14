/** Existing public/tngo-system-test.vtt, carried into the labelled native test player. */
export const testCues = [
  { start: 0, end: 3, text: "TNGO playback systems test." },
  {
    start: 3,
    end: 7,
    text: "Owned media archive. Signed delivery. Cross-device progress.",
  },
  {
    start: 7,
    end: 10,
    text: "Built for freedom. Built for independence. Built for shooters.",
  },
];
export function captionAt(seconds: number) {
  return (
    testCues.find((cue) => seconds >= cue.start && seconds < cue.end)?.text ??
    ""
  );
}
