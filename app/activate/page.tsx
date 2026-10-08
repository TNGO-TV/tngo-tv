import ActivationForm from "./activation-form";

type ActivatePageProps = { searchParams: Promise<{ code?: string }> };

export default async function ActivatePage({ searchParams }: ActivatePageProps) {
  const { code = "" } = await searchParams;
  return <ActivationForm key={code} initialCode={code} />;
}
