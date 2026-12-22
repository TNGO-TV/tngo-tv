import React, { useCallback } from "react";
import { Pressable, View } from "react-native";
import { Action, Copy, EmptyMedia, Picture, Rail, Tile } from "./foundations.tsx";
import { parseSquad, type FilmCard, type SquadMember } from "./catalogue.ts";
import { AppError } from "./contracts.ts";
import { siteImage } from "./site-data.ts";
import { usePublicResource } from "./public-resource.ts";
import { PublicStatus } from "./calendar-screens.tsx";
import type { createTransport } from "./transport.ts";

type Api = ReturnType<typeof createTransport>;
type Play = (id: string, storyIds?: string[]) => void;
const joinSquad = "/creators/onboarding";

export function useSquad(api: Api) {
  return usePublicResource(
    useCallback(
      (signal) => api.request("/api/mobile/v1/squad", parseSquad, { signal, auth: "optional" }),
      [api],
    ),
  );
}

/** Pro Squad channels: the creators who publish on TNGO. */
export function SquadList({
  api,
  width,
  query = "",
  onMember,
  open,
}: {
  api: Api;
  width: number;
  query?: string;
  onMember: (slug: string) => void;
  open: (href: string) => void;
}) {
  const resource = useSquad(api);
  const members = (resource.data ?? []).filter((member) =>
    member.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <View style={{ gap: 24 }} testID="squad-list">
      <PublicStatus resource={resource} />
      {members.map((member) => (
        <MemberCard key={member.slug} member={member} width={width} open={onMember} />
      ))}
      {!members.length && (
        <>
          <EmptyMedia width={width} />
          {resource.data && (
            <Copy muted>
              {query
                ? "No Pro Squad channels match your search."
                : "Pro Squad channels appear here as each one is published."}
            </Copy>
          )}
        </>
      )}
      <Action label="Join the Pro Squad" secondary onPress={() => open(joinSquad)} />
    </View>
  );
}
function MemberCard({
  member,
  width,
  open,
}: {
  member: SquadMember;
  width: number;
  open: (slug: string) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={member.name}
      onPress={() => open(member.slug)}
      style={{ gap: 12 }}
    >
      <Picture uri={member.image} alt={member.name} ratio={16 / 9} width={width} />
      <Copy kind="h3">{member.name}</Copy>
      {!!member.description && <Copy lines={3}>{member.description}</Copy>}
    </Pressable>
  );
}

export function SquadMemberScreen({
  api,
  slug,
  width,
  play,
  footer,
}: {
  api: Api;
  slug: string;
  width: number;
  play: Play;
  footer: React.ReactNode;
}) {
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const members = await api.request("/api/mobile/v1/squad", parseSquad, {
          signal,
          auth: "optional",
        });
        const member = members.find((item) => item.slug === slug);
        if (!member) throw new AppError("NOT_FOUND");
        return member;
      },
      [api, slug],
    ),
  );
  const member = resource.data;
  return (
    <View style={{ padding: 20, gap: 32 }} testID="squad-member">
      <PublicStatus resource={resource} />
      <Picture uri={member?.image ?? null} alt={member?.name ?? ""} ratio={16 / 9} width={width} />
      {member && (
        <View style={{ gap: 12 }}>
          <Copy kind="h1">{member.name}</Copy>
          {!!member.description && <Copy>{member.description}</Copy>}
          {!!member.disclosure && (
            <Copy kind="small" muted>
              {member.disclosure}
            </Copy>
          )}
        </View>
      )}
      <FilmRail title="Films" items={member?.films ?? []} width={width} play={play} />
      <FilmRail title="Stories" items={member?.stories ?? []} width={width} play={play} />
      {footer}
    </View>
  );
}

/** One row of films (16:9) or Stories (9:16). An empty row keeps its place. */
export function FilmRail({
  title,
  items,
  width,
  play,
  more,
}: {
  title: "Films" | "Stories";
  items: readonly FilmCard[];
  width: number;
  play: Play;
  more?: () => void;
}) {
  const ratio = title === "Films" ? 16 / 9 : 9 / 16;
  return (
    <Rail
      title={title}
      ratio={ratio}
      items={items}
      width={width}
      more={more}
      render={(item) => {
        const film = item as FilmCard;
        return (
          <Tile
            title={film.title}
            uri={siteImage(film.artworkPath)}
            width={width}
            ratio={ratio}
            onPress={() =>
              play(film.id, title === "Stories" ? items.map((story) => story.id) : undefined)
            }
          />
        );
      }}
    />
  );
}
