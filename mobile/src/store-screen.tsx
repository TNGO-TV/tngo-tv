import React from "react";
import { Pressable, View } from "react-native";
import { Action, Copy } from "./foundations.tsx";
import { useThemeColors } from "./theme.ts";
import { TngoExternalHandoffIcon, TngoFflShieldIcon, TngoStoreIcon } from "./icons/tngo-icons.tsx";

/** Every order, FFL transfer and Tervory Pay checkout completes on the web store. */
export const SHOP_ORIGIN = "https://shop.tngo.tv";

/** A shop.tngo.tv address. The app never builds a cart, price or payment of its own. */
export function shopHref(path = "/", query?: Record<string, string>) {
  const url = new URL(path, SHOP_ORIGIN);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  return url.href;
}

export const storeBrands = [
  { name: "POF USA", category: "Firearms" },
  { name: "Archon", category: "Firearms" },
  { name: "Grayboe", category: "Stocks & chassis" },
  { name: "MDT", category: "Chassis & accessories" },
  { name: "OA Defense", category: "Firearms" },
  { name: "Norma Ammunition", category: "Ammunition" },
  { name: "Leupold Optics", category: "Optics" },
  { name: "Vortex Optics", category: "Optics" },
  { name: "Mission First Tactical", category: "Accessories" },
] as const;

export const storeCollections = [
  { title: "Firearms", slug: "firearms" },
  { title: "Optics & Sights", slug: "optics" },
  { title: "Ammunition", slug: "ammunition" },
  { title: "Accessories & Range Kit", slug: "accessories" },
] as const;

/**
 * Native Store browsing. Nothing is sold in the app: no cart, no prices, no in-app purchase.
 * Each brand, collection and the TNGO Merch shelf hands off to shop.tngo.tv in the browser.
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
        <Copy muted>Browse TNGO partner brands and USA-made TNGO Merch.</Copy>
      </View>

      <View
        testID="store-handoff-disclosure"
        accessible
        accessibilityLabel="Checkout completes on shop.tngo.tv. Orders, FFL transfers and Tervory Pay are handled there, not in this app."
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
            Orders, FFL transfers and Tervory Pay are handled on shop.tngo.tv, not in this app.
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
        <Copy kind="h3">Partner brands</Copy>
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

      <View
        testID="store-ffl"
        style={{
          flexDirection: "row",
          gap: 12,
          padding: 16,
          backgroundColor: colors.panel,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <TngoFflShieldIcon color={colors.olive} />
        <View style={{ flex: 1, gap: 4 }}>
          <Copy kind="title">FFL transfers</Copy>
          <Copy kind="small" muted>
            Firearm orders ship to a licensed FFL dealer you choose on shop.tngo.tv.
          </Copy>
        </View>
      </View>

      <Action label="Open shop.tngo.tv" onPress={() => open(shopHref("/"))} />
    </View>
  );
}
