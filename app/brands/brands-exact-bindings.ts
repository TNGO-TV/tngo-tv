import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../academy/academy-exact-bindings";

export type DirectoryBrand = {
  slug: string;
  name: string;
  href: string;
  logo: string;
  logoSet?: string;
  still?: string;
  stillSet?: string;
};

/** Brands opening frames: each carousel slide and list row belongs to one signed brand,
 * in the published directory order; the brand's own logo and hero still fill its LOGO and IMAGE slots. */
export function brandsDirectoryBindings(layouts: RouteLayouts, brands: DirectoryBrand[]) {
  return bindDevices(layouts, (tree, set) => {
    const carousel = tree.section("Curved carousel");
    if (carousel) {
      set(carousel, { scroller: true, label: "Brands" });
      tree.children(carousel).forEach((slide, index) => {
        set(slide, { snap: true });
        const brand = brands[index];
        for (const arrow of tree.find(slide, "Icon/ChevronLeft"))
          set(arrow, { scroll: { target: carousel.id, direction: -1 }, label: "Previous brand" });
        for (const arrow of tree.find(slide, "Icon/ChevronRight"))
          set(arrow, { scroll: { target: carousel.id, direction: 1 }, label: "Next brand" });
        if (!brand) return;
        set(tree.textNamed(slide, "Name"), { text: brand.name });
        for (const hero of tree.find(slide, "Brand hero"))
          set(hero, {
            href: brand.href,
            label: brand.name,
            ...(brand.still
              ? {
                  image: {
                    src: brand.still,
                    srcSet: brand.stillSet,
                    alt: "",
                    priority: index === 0,
                    eager: true,
                    behind: true,
                  },
                }
              : {}),
          });
        if (brand.logo)
          for (const logo of tree.find(slide, "Carousel logo"))
            set(logo, {
              image: { src: brand.logo, srcSet: brand.logoSet, alt: brand.name, eager: true },
            });
      });
    }
    const list = tree.section("Brands list");
    const rows = list
      ? tree.descendants(list).filter((node) => node.name.startsWith("Brand link /"))
      : [];
    const logos = tree.root
      ? tree.children(tree.root).filter((node) => tree.base(node) === "Brand list logo")
      : [];
    rows.forEach((row, index) => {
      const brand = brands[index];
      if (!brand) return;
      set(row, { href: brand.href, label: brand.name });
      set(tree.textNamed(row, "Name"), { text: brand.name });
      if (logos[index] && brand.logo)
        set(logos[index], { image: { src: brand.logo, srcSet: brand.logoSet, alt: "" } });
    });
    bindFooter(tree, set);
  });
}
