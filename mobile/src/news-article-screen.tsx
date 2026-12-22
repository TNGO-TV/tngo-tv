import React, { useCallback, useEffect, useState } from "react";
import { Image, Share, Text, View } from "react-native";
import { Action, Copy, Picture, type } from "./foundations.tsx";
import { parseArticle, type ArticleBlock, type ArticleSpan } from "./site-data.ts";
import { SITE } from "./runtime.ts";
import { usePublicResource } from "./public-resource.ts";
import { PublicStatus } from "./calendar-screens.tsx";
import { useThemeColors } from "./theme.ts";
import type { createTransport } from "./transport.ts";

/** A published News article, read inside the app. */
export function NewsArticleScreen({
  api,
  slug,
  width,
  open,
  footer,
}: {
  api: ReturnType<typeof createTransport>;
  slug: string;
  width: number;
  open: (href: string) => void;
  footer: React.ReactNode;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(`/api/mobile/v1/news/${slug}`, (value) => parseArticle(value, slug), {
          signal,
          auth: "optional",
        }),
      [api, slug],
    ),
  );
  const article = resource.data;
  return (
    <View style={{ padding: 20, gap: 24 }} testID="news-article">
      <PublicStatus resource={resource} />
      {!article && <Picture uri={null} alt="" ratio={16 / 9} width={width} />}
      {article && (
        <>
          <View style={{ gap: 12 }}>
            {!!(article.subCategory || article.date) && (
              <Copy kind="small" muted>
                {[article.subCategory, article.date].filter(Boolean).join(" · ")}
              </Copy>
            )}
            <Copy kind="h1">{article.title}</Copy>
            {!!article.description && <Copy>{article.description}</Copy>}
          </View>
          <Picture uri={article.image} alt={article.title} ratio={16 / 9} width={width} />
          {article.body.map((block, index) => (
            <Block key={index} block={block} width={width} open={open} />
          ))}
          <Action
            label="Share"
            secondary
            onPress={() => {
              void Share.share({ message: SITE + article.path }).catch(() => {});
            }}
          />
        </>
      )}
      {footer}
    </View>
  );
}
function Spans({ spans, open }: { spans: ArticleSpan[]; open: (href: string) => void }) {
  return spans.map((span, index) => (
    <Text
      key={index}
      accessibilityRole={span.href ? "link" : undefined}
      onPress={span.href ? () => open(span.href!) : undefined}
      style={{
        ...(span.bold ? { fontFamily: "BarlowBold" } : {}),
        ...(span.italic ? { fontStyle: "italic" as const } : {}),
        ...(span.href ? { textDecorationLine: "underline" as const } : {}),
      }}
    >
      {span.text}
    </Text>
  ));
}
function Block({
  block,
  width,
  open,
}: {
  block: ArticleBlock;
  width: number;
  open: (href: string) => void;
}) {
  const colors = useThemeColors();
  switch (block.type) {
    case "hr":
      return <View style={{ height: 1, backgroundColor: colors.border }} />;
    case "image":
      return <ArticleImage key={block.src} {...block} width={width} />;
    case "film":
      return <Action label="Watch the film" onPress={() => open(`/watch/films/${block.id}`)} />;
    case "ul":
    case "ol":
      return (
        <View style={{ gap: 8 }}>
          {block.items.map((spans, index) => (
            <View key={index} style={{ flexDirection: "row", gap: 12 }}>
              <Copy>{block.type === "ol" ? `${index + 1}.` : "•"}</Copy>
              <Copy style={{ flex: 1 }}>
                <Spans spans={spans} open={open} />
              </Copy>
            </View>
          ))}
        </View>
      );
    case "quote":
      return (
        <View style={{ borderLeftWidth: 3, borderColor: colors.mark, paddingLeft: 16 }}>
          <Copy style={type.title}>
            <Spans spans={block.spans} open={open} />
          </Copy>
        </View>
      );
    default:
      return (
        <Copy kind={block.type === "p" ? "body" : block.type === "h2" ? "h2" : "h3"}>
          <Spans spans={block.spans} open={open} />
        </Copy>
      );
  }
}
/** Article pictures come in many shapes. Each one keeps its own; none is cropped. */
function ArticleImage({
  src,
  alt,
  credit,
  width,
}: {
  src: string;
  alt: string;
  credit: string;
  width: number;
}) {
  const [ratio, setRatio] = useState<number>();
  useEffect(() => {
    let alive = true;
    Image.getSize(
      src,
      (w, h) => {
        if (alive && w > 0 && h > 0) setRatio(w / h);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [src]);
  return (
    <View style={{ gap: 8 }}>
      {ratio ? (
        <Image
          source={{ uri: src }}
          accessibilityLabel={alt}
          resizeMode="contain"
          style={{ width, height: width / ratio }}
        />
      ) : (
        <Picture uri={null} alt={alt} ratio={16 / 9} width={width} />
      )}
      {!!credit && (
        <Copy kind="small" muted>
          {credit}
        </Copy>
      )}
    </View>
  );
}
