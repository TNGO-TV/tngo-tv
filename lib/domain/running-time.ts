/** Running time as a streaming service shows it: "1 h 4 min", "12 min", "45 s". */
export function runningTime(durationMs?: number) {
  if (!durationMs || durationMs < 1000) return "";
  const seconds = Math.round(durationMs / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
