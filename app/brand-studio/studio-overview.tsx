"use client";
import { type RefObject, useEffect, useState } from "react";
import type { frameTree } from "../figma-layouts/bind";
import type { LayoutNode, NodeBinding } from "../figma-layouts/figma-layout-view";
import "./studio-overview.css";
import { contentCheckLabel } from "../../lib/domain/content-check";

type Overview = {
  name: string;
  description: string;
  path: string | null;
  website: string | null;
  media: {
    id: string;
    title: string;
    status: string;
    /** 1 when the uploader confirmed the rights; null for Flares (no rights declaration). */
    rights: number | null;
    updated: string;
  }[];
};
type ProfileDraft = { description: string } & Record<string, unknown>;
type Profile = { version: number; draft: ProfileDraft };

/** Library and review rows: published, or the content check's state (cleared, removed as
 * illegal, awaiting check). */
export const reviewStateLabel = (status: string) =>
  status === "live" ? "Published" : contentCheckLabel(status);

const updatedDate = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
function reviewRow(item: Overview["media"][number]) {
  const rights =
    item.rights === null ? "Not required" : item.rights ? "Confirmed" : "Not confirmed";
  const updated = Number.isNaN(Date.parse(item.updated))
    ? item.updated
    : updatedDate.format(new Date(item.updated));
  return `Title · ${item.title} / Rights · ${rights} / State · ${reviewStateLabel(item.status)} / Updated · ${updated}`;
}

/** The profile draft endpoint for each kind of channel; other channels have no public profile,
 * so their "Save draft" is switched off. */
function profileEndpoint(slug: string, channelType: string) {
  const kind = {
    manufacturer: "public-profile",
    creator: "creator-profile",
    business: "business-profile",
  }[channelType];
  return kind ? `/api/brand-studio/channels/${encodeURIComponent(slug)}/${kind}` : null;
}

async function readJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as T;
}

type Tree = ReturnType<typeof frameTree>;
type Set = (node: LayoutNode | undefined, binding: NodeBinding) => void;

/** The overview tab: the frame's panels with the channel's records and working controls. */
export function useStudioOverview({
  slug,
  channelType,
  canEdit,
  channels,
  changeChannel,
  openUpload,
  openProfile,
  profileRevision,
  authoritySequence,
  artwork,
}: {
  slug: string;
  channelType: string;
  canEdit: boolean;
  channels: Array<{ slug: string; name: string }>;
  changeChannel: (slug: string) => void;
  openUpload: () => void;
  openProfile: () => void;
  profileRevision: number;
  authoritySequence: RefObject<number>;
  /** Same-origin artwork for a library item, when it has one. */
  artwork: (mediaId: string) => string | null;
}) {
  const [data, setData] = useState<Overview | null>(null);
  const [loaded, setLoaded] = useState<{ endpoint: string; profile: Profile } | null>(null);
  const [description, setDescription] = useState("");
  const [query, setQuery] = useState("");
  const [save, setSave] = useState<"" | "saving" | "saved" | "failed" | "changed">("");
  const endpoint = profileEndpoint(slug, channelType);
  const profile = loaded && loaded.endpoint === endpoint ? loaded.profile : null;

  useEffect(() => {
    if (!slug) return;
    const abort = new AbortController();
    void readJson<Overview>(`/api/brand-studio/channels/${encodeURIComponent(slug)}/overview`, {
      signal: abort.signal,
    })
      .then((value) => !abort.signal.aborted && setData(value))
      .catch(() => undefined);
    if (endpoint)
      void readJson<{ profile: Profile }>(endpoint, { signal: abort.signal })
        .then(({ profile: value }) => {
          if (abort.signal.aborted) return;
          setLoaded({ endpoint, profile: value });
          setSave("");
          setDescription(value.draft.description ?? "");
        })
        .catch(() => undefined);
    return () => abort.abort();
  }, [slug, endpoint, profileRevision]);

  const needsSetup = channelType === "manufacturer" && profile?.version === 0;
  const saveDraft = async () => {
    if (!canEdit || !endpoint || !profile || needsSetup) return;
    const authority = authoritySequence.current;
    setSave("saving");
    try {
      const { profile: value } = await readJson<{ profile: Profile }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ ...profile.draft, description, expectedVersion: profile.version }),
      });
      if (authority !== authoritySequence.current) return;
      setLoaded({ endpoint, profile: value });
      setDescription((current) =>
        current === description ? (value.draft.description ?? "") : current,
      );
      setSave("saved");
    } catch (reason) {
      if (authority !== authoritySequence.current) return;
      setSave(reason instanceof Error && reason.message === "409" ? "changed" : "failed");
    }
  };

  const dirty = Boolean(profile && description !== (profile.draft.description ?? ""));
  const media = (data?.media ?? []).filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (tree: Tree, set: Set) => {
    const selector = tree.section("Your channel");
    if (selector) {
      const [picker, search] = tree.find(selector, "Input");
      set(picker, {
        element: (
          <select
            className="studioField"
            aria-label="Channel"
            value={slug}
            onChange={(event) => changeChannel(event.currentTarget.value)}
          >
            {channels.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        ),
      });
      set(search, {
        element: (
          <input
            className="studioField"
            aria-label="Search workspace"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        ),
      });
      set(tree.find(selector, "Button")[0], {
        onClick: openUpload,
        disabled: !canEdit,
        label: "Upload media",
      });
    }

    const library = tree.section("Channel library");
    const row = library && tree.find(library, "film placeholders")[0];
    const template = row && tree.children(row)[0];
    if (row && media.length === 0) {
      for (const slot of tree.find(row, "Media")) {
        if (!slot.box) continue;
        const surface = Number.isInteger(slot.box[3]) ? "studio-media" : "studio-media-phone";
        set(slot, { decoration: { surface } });
        for (const chip of tree.find(slot, "Slot type"))
          set(chip, { decoration: { surface: "studio-media-chip" } });
      }
    }
    if (row && template && media.length) {
      const title = tree.textNamed(template, "Title")!;
      const meta = tree.textNamed(template, "Meta")!;
      const slot = tree.find(template, "Media")[0];
      set(row, {
        list: media.map((item) => {
          const src = artwork(item.id);
          return {
            key: item.id,
            template: template.id,
            bindings: {
              [title.id]: { text: item.title, cmsText: true },
              [meta.id]: { text: reviewStateLabel(item.status), cmsText: true },
              ...(src && slot
                ? { [slot.id]: { image: { src, alt: "", fit: "cover" as const } } }
                : {}),
            },
          };
        }),
        listLayout: { direction: "row" },
      });
    }

    const identity = tree.section("Public identity") ?? tree.section("Appearance");
    if (identity) {
      const [name, about, website] = tree.find(identity, "Input");
      // The name and website come from the verified profile; they change through identity review.
      set(name, {
        element: (
          <input
            className="studioField"
            aria-label="Channel name"
            value={data?.name ?? ""}
            readOnly
          />
        ),
      });
      set(about, {
        element: (
          <textarea
            className="studioField"
            aria-label="Description"
            maxLength={600}
            value={profile ? description : ""}
            readOnly={!endpoint || !canEdit || !profile || needsSetup}
            onChange={(event) => {
              setDescription(event.target.value);
              setSave((current) => (current === "saving" || current === "changed" ? current : ""));
            }}
          />
        ),
      });
      set(website, {
        element: (
          <input
            className="studioField"
            aria-label="Website"
            value={data?.website ?? ""}
            readOnly
          />
        ),
      });
      const button = tree.find(identity, "Button")[0];
      const setup = canEdit && needsSetup;
      const label =
        save === "saving"
          ? "Saving…"
          : save === "saved" && !dirty
            ? "Draft saved"
            : save === "failed"
              ? "Try again"
              : save === "changed"
                ? "Reload to save"
                : "Save draft";
      set(button, {
        onClick: setup ? openProfile : () => void saveDraft(),
        disabled:
          !setup &&
          (!endpoint || !canEdit || !profile || save === "saving" || save === "changed" || !dirty),
        label: setup ? "Set up profile" : "Save draft",
      });
      set(tree.textIn(button), { text: setup ? "Set up profile" : label });
    }

    const table = tree.section("Data table");
    if (table && media.length) {
      const [header, record] = tree.children(table);
      const text = tree.textIn(record)!;
      set(table, {
        list: [
          { key: "heading", template: header.id },
          ...media.map((item) => ({
            key: item.id,
            template: record.id,
            bindings: {
              [text.id]: { text: reviewRow(item), cmsText: true },
              [record.id]: { label: reviewRow(item) },
            },
          })),
        ],
        listLayout: { grow: true },
      });
    }
  };
}
