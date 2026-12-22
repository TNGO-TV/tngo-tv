import React, { useCallback, useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Action, Copy } from "./foundations.tsx";
import { parseSearch, searchKinds } from "./site-data.ts";
import { usePublicResource } from "./public-resource.ts";
import { PublicStatus } from "./calendar-screens.tsx";
import { useThemeColors } from "./theme.ts";
import type { createTransport } from "./transport.ts";

/** Letters and numbers only: the site matches words, and punctuation would only break the address. */
export const searchWords = (value: string) =>
  (value.match(/[\p{L}\p{N}]+/gu) ?? []).join(" ").slice(0, 100).trim();

/** One search across Brand Channels, films, Flares, courses, News and people. */
export function SearchScreen({
  api,
  open,
  people,
}: {
  api: ReturnType<typeof createTransport>;
  open: (href: string) => void;
  people: () => void;
}) {
  const colors = useThemeColors();
  const [value, setValue] = useState("");
  const [query, setQuery] = useState("");
  // Wait for a pause in typing: the site limits how many searches one phone can make a minute.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(searchWords(value)), 400);
    return () => clearTimeout(timer);
  }, [value]);
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        query
          ? api.request(`/api/search?q=${encodeURIComponent(query)}`, parseSearch, {
              signal,
              auth: "optional",
            })
          : Promise.resolve(null),
      [api, query],
    ),
  );
  return (
    <View style={{ padding: 20, gap: 24 }} testID="search-screen">
      <TextInput
        accessibilityLabel="Search TNGO"
        placeholder="Search TNGO"
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={setValue}
        maxLength={100}
        autoFocus
        returnKeyType="search"
        onSubmitEditing={() => setQuery(searchWords(value))}
        style={{
          minHeight: 48,
          paddingHorizontal: 16,
          color: colors.text,
          backgroundColor: colors.panel,
          borderWidth: 1,
          borderColor: colors.border,
          fontFamily: "Barlow",
          fontSize: 17,
        }}
      />
      {!!query && <PublicStatus resource={resource} />}
      {resource.data?.map((hit) => (
        <Pressable
          key={hit.id}
          accessibilityRole="link"
          accessibilityLabel={`${searchKinds[hit.kind]}: ${hit.title}`}
          onPress={() => open(hit.href)}
          style={{ gap: 4, minHeight: 44, justifyContent: "center" }}
        >
          <Copy kind="small" muted>
            {searchKinds[hit.kind]}
          </Copy>
          <Copy kind="title" lines={3}>
            {hit.title}
          </Copy>
        </Pressable>
      ))}
      {resource.data?.length === 0 && <Copy muted>Nothing published matches “{query}”.</Copy>}
      <Action label="Find people" secondary onPress={people} />
    </View>
  );
}
