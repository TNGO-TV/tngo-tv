import { StudioDirectory } from "../studio-directory";

export default function BrandsStudio() {
  return (
    <StudioDirectory
      title="Brands"
      sections={[
        {
          title: "Brand presentation capacity",
          action: "Manage capacity",
          href: "/studio/brands/capacity",
        },
        {
          title: "Official channel workspaces",
          action: "Open Channel Studio",
          href: "/channel-studio",
        },
        { title: "Upload brand media", action: "Upload media", href: "/studio/intake" },
        { title: "Review & release", action: "Review media", href: "/studio/media-review" },
        { title: "Brand enquiries", action: "Open enquiries", href: "/studio/enquiries" },
      ]}
    />
  );
}
