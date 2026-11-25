import { isAnalyticsEvent, sanitizeAnalyticsProperties, type AnalyticsEvent } from "../domain/product-analytics";

type Capture = (event: AnalyticsEvent, properties: Record<string, string | number | boolean>) => void;

let capture: Capture = () => {};

export function bindProductAnalytics(next: Capture) {
  capture = next;
}

export function captureProductEvent(event: string, properties?: unknown) {
  if (!isAnalyticsEvent(event)) return;
  capture(event, sanitizeAnalyticsProperties(properties));
}
