export type TrackSample = {
  t_ms: number;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
};

export type ZinzanMoment = {
  id: string;
  start_ms: number;
  end_ms: number;
  track: TrackSample[] | null;
  product: {
    sku: string;
    name: string;
    image_url: string | null;
    price: { amount: string; currency: string };
  };
};

// The service draws only tracked boxes. Like its widget, keep the last sample
// briefly and hide the dot halfway across a transition to an invisible sample.
export function dotAt(moment: ZinzanMoment, time: number) {
  const samples = moment.track;
  if (
    !samples?.length ||
    time < moment.start_ms ||
    time >= moment.end_ms ||
    time < samples[0].t_ms ||
    time > samples[samples.length - 1].t_ms + 100
  )
    return null;
  let low = 0,
    high = samples.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (samples[mid].t_ms <= time) low = mid;
    else high = mid - 1;
  }
  const a = samples[low],
    b = samples[low + 1];
  if (!a.visible) return null;
  const fraction = b ? (time - a.t_ms) / (b.t_ms - a.t_ms) : 0;
  if (b && !b.visible && fraction >= 0.5) return null;
  const f = b?.visible ? fraction : 0;
  const x = a.x + a.w / 2,
    y = a.y + a.h / 2;
  return { x: x + f * ((b ? b.x + b.w / 2 : x) - x), y: y + f * ((b ? b.y + b.h / 2 : y) - y) };
}
