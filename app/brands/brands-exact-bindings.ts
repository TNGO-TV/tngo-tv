import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../academy/academy-exact-bindings";

export type DirectoryBrand = { slug: string; name: string; href: string; logo: string; logoSet?: string; still?: string; stillSet?: string };
const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Brands opening frames: each carousel slide and list row belongs to one signed brand,
 * matched by name; the brand's own logo and hero still fill its LOGO and IMAGE slots. */
export function brandsDirectoryBindings(layouts: RouteLayouts, brands: DirectoryBrand[]) {
  const match = (label: string | undefined, index: number) => {
    const wanted = key(label ?? "");
    return brands.find(brand => wanted && (key(brand.name).startsWith(wanted) || wanted.startsWith(key(brand.name)))) ?? brands[index];
  };
  return bindDevices(layouts, (tree, set) => {
    const carousel = tree.section("Curved carousel");
    if (carousel) {
      set(carousel, { scroller: true, label: "Brands" });
      tree.children(carousel).forEach((slide, index) => {
        set(slide, { snap: true });
        const brand = match(tree.base(slide), index);
        for (const arrow of tree.find(slide, "Icon/ChevronLeft")) set(arrow, { scroll: { target: carousel.id, direction: -1 }, label: "Previous brand" });
        for (const arrow of tree.find(slide, "Icon/ChevronRight")) set(arrow, { scroll: { target: carousel.id, direction: 1 }, label: "Next brand" });
        if (!brand) return;
        set(tree.textNamed(slide, "Name"), { text: brand.name });
        for (const hero of tree.find(slide, "Brand hero")) set(hero, { href: brand.href, label: brand.name, ...(brand.still ? { image: { src: brand.still, srcSet: brand.stillSet, alt: "", priority: index === 0 } } : {}) });
        for (const logo of tree.find(slide, "Carousel logo")) set(logo, { image: { src: brand.logo, srcSet: brand.logoSet, alt: brand.name } });
      });
    }
    const list = tree.section("Brands list");
    const rows = list ? tree.descendants(list).filter(node => node.name.startsWith("Brand link /")) : [];
    const logos = tree.root ? tree.children(tree.root).filter(node => tree.base(node) === "Brand list logo") : [];
    rows.forEach((row, index) => {
      const brand = match(row.name.replace("Brand link /", "").trim(), index);
      if (!brand) return;
      set(row, { href: brand.href, label: brand.name });
      set(tree.textNamed(row, "Name"), { text: brand.name });
      if (logos[index]) set(logos[index], { image: { src: brand.logo, srcSet: brand.logoSet, alt: "" } });
    });
    bindFooter(tree, set);
  });
}
