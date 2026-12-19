import React from "react";
import { Pressable, View } from "react-native";
import { Action, Copy } from "./foundations.tsx";
import { useThemeColors } from "./theme.ts";
import { TngoExternalHandoffIcon, TngoStoreIcon } from "./icons/tngo-icons.tsx";

/** Physical merchandise and non-regulated gear orders complete on the web store. */
export const SHOP_ORIGIN = "https://shop.tngo.tv";

/** A shop.tngo.tv address. The app never builds an in-app cart, price or IAP flow. */
export function shopHref(path = "/", query?: Record<string, string>) {
  const url = new URL(path, SHOP_ORIGIN);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  return url.href;
}

export const storeBrands = [
  { name: "Leupold Optics", category: "Optics & Rangefinders" },
  { name: "Vortex Optics", category: "Optics & Binoculars" },
  { name: "Grayboe", category: "Stocks & Gear" },
  { name: "MDT", category: "Chassis & Range Accessories" },
  { name: "Mission First Tactical", category: "Bags, Packs & Accessories" },
] as const;

export const storeCollections = [
  { title: "Optics & Sights", slug: "optics" },
  { title: "Range Bags & Accessories", slug: "accessories" },
  { title: "TNGO Apparel & Merch", slug: "apparel" },
] as const;

/**
 * Working Store tab showing non-regulated gear, optics, accessories and USA-made TNGO Merch.
 * Every order hands off cleanly to shop.tngo.tv in the browser (zero firearm/ammunition links).
 */
export function StoreScreen({ open }: { open: (url: string) => void }) {
  const colors = useThemeColors();
  const row = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 16,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.panel,
    borderBottomWidth: 1,
    borderColor: colors.border,
  };
  return (
    <View testID="store-screen" style={{ padding: 20, gap: 24, backgroundColor: colors.page }}>
      <View style={{ gap: 8 }}>
        <Copy kind="label" style={{ color: colors.olive }}>
          TNGO Store
        </Copy>
        <Copy kind="h1">Store</Copy>
        <Copy muted>Shop optics, range gear, partner accessories and USA-made TNGO Merch.</Copy>
      </View>

      <View
        testID="store-handoff-disclosure"
        accessible
        accessibilityLabel="Checkout completes on shop.tngo.tv. Physical merchandise and gear orders are handled via Tervory Pay on shop.tngo.tv."
        style={{
          flexDirection: "row",
          gap: 12,
          padding: 16,
          backgroundColor: colors.tint,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <TngoExternalHandoffIcon color={colors.olive} />
        <View style={{ flex: 1, gap: 4 }}>
          <Copy kind="title">Checkout completes on shop.tngo.tv</Copy>
          <Copy kind="small" muted>
            Physical merchandise and gear orders are handled via Tervory Pay on shop.tngo.tv.
          </Copy>
        </View>
      </View>

      <View testID="store-merch" style={{ gap: 12 }}>
        <Copy kind="h3">TNGO Merch</Copy>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="TNGO Merch, made in the USA. Opens shop.tngo.tv"
          onPress={() => open(shopHref("/collections/apparel"))}
          style={[row, { borderWidth: 1 }]}
        >
          <TngoStoreIcon color={colors.olive} />
          <View style={{ flex: 1, gap: 2 }}>
            <Copy kind="title">TNGO Merch</Copy>
            <Copy kind="small" muted>
              Made in the USA
            </Copy>
          </View>
          <TngoExternalHandoffIcon size={20} color={colors.muted} />
        </Pressable>
      </View>

      <View testID="store-brands" style={{ gap: 12 }}>
        <Copy kind="h3">Partner gear & optics</Copy>
        <View style={{ borderTopWidth: 1, borderColor: colors.border }}>
          {storeBrands.map((brand) => (
            <Pressable
              key={brand.name}
              accessibilityRole="link"
              accessibilityLabel={`${brand.name}, ${brand.category}. Opens shop.tngo.tv`}
              onPress={() => open(shopHref("/", { q: brand.name }))}
              style={row}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Copy kind="title">{brand.name}</Copy>
                <Copy kind="small" muted>
                  {brand.category}
                </Copy>
              </View>
              <TngoExternalHandoffIcon size={20} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      </View>

      <View testID="store-collections" style={{ gap: 12 }}>
        <Copy kind="h3">Shop by category</Copy>
        <View style={{ borderTopWidth: 1, borderColor: colors.border }}>
          {storeCollections.map((collection) => (
            <Pressable
              key={collection.slug}
              accessibilityRole="link"
              accessibilityLabel={`${collection.title}. Opens shop.tngo.tv`}
              onPress={() => open(shopHref(`/collections/${collection.slug}`))}
              style={row}
            >
              <Copy kind="title" style={{ flex: 1 }}>
                {collection.title}
              </Copy>
              <TngoExternalHandoffIcon size={20} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      </View>

      <Action label="Open shop.tngo.tv" onPress={() => open(shopHref("/"))} />
    </View>
  );
}
