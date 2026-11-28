import ActivationForm from "./activation-form";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/activate.json";

type ActivatePageProps = { searchParams: Promise<{ code?: string }> };

export default async function ActivatePage({ searchParams }: ActivatePageProps) {
  const { code = "" } = await searchParams;
  return (
    <ActivationForm key={code} initialCode={code} layouts={layouts as unknown as RouteLayouts} />
  );
}
