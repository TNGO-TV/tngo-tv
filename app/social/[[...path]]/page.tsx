import { SocialApp } from "../social-app";
export const metadata = { title: "Social · TNGO", robots: { index: false, follow: false } };
export default async function SocialPage({
  params,
}: {
  params: Promise<{
    path?: string[];
  }>;
}) {
  const { path = [] } = await params;
  return <SocialApp path={path} />;
}
