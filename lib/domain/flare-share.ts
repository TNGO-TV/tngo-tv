/** Public share fields for one Flare. Email addresses and orders are not part of this payload. */
export function flareShareFields(input: { origin: string; path: string; id: string; channelName: string; body: string }) {
  const path = input.path.startsWith("/") ? input.path : `/${input.path}`;
  const url = new URL(path, input.origin);
  url.hash = `flare-${input.id}`;
  return { title: input.channelName, text: input.body, url: url.toString() };
}
