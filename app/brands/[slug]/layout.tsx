import "../../manufacturers/[slug]/official-channel.css";
import "../../manufacturers/official-media-library.css";
import "../../manufacturers/brand-channel-standard.css";
import "../../manufacturers/brand-channel-masthead.css";

export default function BrandChannelLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
