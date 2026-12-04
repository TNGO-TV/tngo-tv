export function parseAcademyTranscript(vtt: string) {
  const seconds = (value: string) =>
    value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  return vtt
    .replaceAll("\r", "")
    .split(/\n{2,}/)
    .flatMap((block) => {
      const lines = block.split("\n");
      const index = lines.findIndex((line) => /^(?:\d{2,}:)?\d{2}:\d{2}\.\d{3} --> /.test(line));
      if (index < 0) return [];
      const [start, tail] = lines[index].split(" --> ");
      const end = tail.split(" ")[0];
      const text = lines
        .slice(index + 1)
        .join(" ")
        .replace(/<[^>]*>/g, "")
        .trim();
      return text && Number.isFinite(seconds(start)) && Number.isFinite(seconds(end))
        ? [{ start: seconds(start), end: seconds(end), text }]
        : [];
    });
}
