import { SiteHeader } from "../site-header";

export default function ManufacturerChannelsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <SiteHeader />
      {children}
    </>
  );
}
