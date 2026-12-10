"use client";
// The parts every Social page is built from: identity (avatar, name, badge), page heads, tabs,
// empty states, the dialog, Report, the Flare card and the person card.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BrandFeedFlare, SocialFlare, SocialProfile } from "../../lib/domain/social";
import { REPORT_REASONS } from "../../lib/domain/social";
import { Icon, ICONS } from "./social-chrome";
import { SocialLink, socialApi } from "./social-data";

const TYPE_LABEL: Record<string, string> = {
  viewer: "Member",
  creator: "Creator",
  brand: "Brand",
  instructor: "Instructor",
};

export const typeLabel = (type: string) => TYPE_LABEL[type] ?? "Member";

/** "now", "5m", "3h", "2d", then a short date. */
export function timeAgo(iso: string, now = Date.now()) {
  const at = new Date(iso).getTime();
  if (!Number.isFinite(at)) return "";
  const seconds = Math.max(0, (now - at) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m";
  if (seconds < 86400) return Math.floor(seconds / 3600) + "h";
  if (seconds < 7 * 86400) return Math.floor(seconds / 86400) + "d";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(at);
}

export function Avatar({
  name,
  size = "md",
  verified = false,
}: {
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  verified?: boolean;
}) {
  const letters = (name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <span
      className={"sx-avatar " + size}
      data-verified={verified ? "true" : undefined}
      aria-hidden="true"
    >
      {letters || <Icon size={18}>{ICONS.user}</Icon>}
    </span>
  );
}

export function VerifiedBadge() {
  return (
    <span className="sx-verified" role="img" aria-label="Verified">
      <Icon size={12}>{ICONS.check}</Icon>
    </span>
  );
}

export function PageHead({
  eyebrow,
  title,
  lead,
  actions,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="sx-head">
      <div className="sx-headRow">
        <div>
          <p className="sx-eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          {lead && <p className="sx-lead">{lead}</p>}
        </div>
        {actions && <div className="sx-headActions">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  variant = "line",
}: {
  items: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  variant?: "line" | "chips";
}) {
  return (
    <div className={"sx-tabs " + variant} role="group" aria-label={label}>
      {items.map(([key, text]) => (
        <button
          type="button"
          key={key}
          aria-pressed={value === key}
          className={value === key ? "active" : undefined}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="sx-empty">
      <span className="sx-emptyIcon">
        <Icon size={26}>{icon}</Icon>
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}

/** A neutral media box for a picture or video that is not there. */
export function SocialEmptyTile({ shape = "flare" }: { shape?: "flare" | "story" | "film" }) {
  return <span className={"sx-blank socialEmptyTile " + shape} aria-hidden="true" />;
}

export function SocialModal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null,
      dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"sx-modal socialModal" + (wide ? " wide" : "")}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < box.left ||
          e.clientX > box.right ||
          e.clientY < box.top ||
          e.clientY > box.bottom
        )
          close();
      }}
    >
      <header className="sx-modalHead">
        <h2>{title}</h2>
        <button type="button" className="sx-iconBtn" aria-label="Close" onClick={close}>
          <Icon size={18}>{ICONS.close}</Icon>
        </button>
      </header>
      <div className="sx-modalBody">{children}</div>
    </dialog>
  );
}

export function ReportButton({
  type,
  id,
  block,
  variant = "button",
}: {
  block?: () => Promise<void>;
  type: string;
  id: string;
  variant?: "button" | "menu";
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState<string>(REPORT_REASONS[0]),
    [details, setDetails] = useState(""),
    [reported, setReported] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        className={variant === "menu" ? "sx-menuItem" : "sx-btn ghost sm"}
        onClick={() => setOpen(true)}
      >
        {reported ? "Reported" : "Report"}
      </button>
      {open && (
        <SocialModal title={"Report this " + type} close={() => setOpen(false)}>
          {reported ? (
            <p className="sx-note" role="status">
              Thanks. Our team will review it.
            </p>
          ) : (
            <form
              className="sx-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                try {
                  await socialApi("reports", { targetType: type, targetId: id, reason, details });
                  setReported(true);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <fieldset className="sx-reasons">
                <legend>What is wrong with it?</legend>
                {REPORT_REASONS.map((r) => (
                  <label key={r} className="sx-reason">
                    <input
                      type="radio"
                      name="reason"
                      checked={reason === r}
                      onChange={() => setReason(r)}
                    />
                    <span>{r}</span>
                  </label>
                ))}
              </fieldset>
              <label className="sx-field">
                <span>Anything else we should know</span>
                <textarea
                  maxLength={2000}
                  rows={3}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </label>
              <div className="sx-formActions">
                <button type="button" className="sx-btn ghost" onClick={() => setOpen(false)}>
                  Cancel
                </button>
                <button disabled={busy} className="sx-btn primary">
                  Send report
                </button>
              </div>
            </form>
          )}
          {block && (
            <div className="sx-blockRow">
              <p>Blocking hides you from each other everywhere on Social.</p>
              <button
                type="button"
                className="sx-btn danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await block();
                    setOpen(false);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Block
              </button>
            </div>
          )}
          {error && (
            <p className="sx-alert" role="alert">
              {error.replaceAll("_", " ")}
            </p>
          )}
        </SocialModal>
      )}
    </>
  );
}

/** A small "more" menu that closes when you click away. */
export function MoreMenu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      const menu = ref.current;
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <details ref={ref} className="sx-more">
      <summary className="sx-iconBtn" aria-label={label}>
        <Icon size={18}>{ICONS.more}</Icon>
      </summary>
      <div className="sx-menu">{children}</div>
    </details>
  );
}

function FlareImages({ flare, detail }: { flare: SocialFlare; detail: boolean }) {
  const [index, setIndex] = useState(0),
    track = useRef<HTMLDivElement>(null);
  const images = flare.images;
  if (!images.length)
    return (
      <div className="sx-flareMedia">
        <SocialEmptyTile />
      </div>
    );
  const go = (next: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  };
  return (
    <div className="sx-flareMedia">
      <div
        className="sx-flareTrack socialPictures"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {images.map((im, i) => (
          <SocialLink
            key={im.id}
            href={detail ? "#flare-actions" : "/social/flares/" + flare.id}
            aria-label={"Open Flare, picture " + (i + 1) + " of " + images.length}
          >
            <picture>
              <source
                type="image/avif"
                srcSet={[360, 720, 1080]
                  .map((w) => `/api/social/images/${im.id}?width=${w} ${w}w`)
                  .join(",")}
              />
              <img
                src={"/api/social/images/" + im.id + "?width=720"}
                srcSet={[360, 720, 1080]
                  .map((w) => `/api/social/images/${im.id}?width=${w} ${w}w`)
                  .join(",")}
                sizes="(max-width:767px) 100vw, 640px"
                width={im.width}
                height={im.height}
                alt={im.alt}
                loading={i === 0 && detail ? "eager" : "lazy"}
                decoding="async"
              />
            </picture>
          </SocialLink>
        ))}
      </div>
      {images.length > 1 && (
        <>
          <span className="sx-count">
            {index + 1} / {images.length}
          </span>
          <button
            type="button"
            className="sx-slide prev"
            aria-label="Previous picture"
            disabled={index === 0}
            onClick={() => go(index - 1)}
          >
            <Icon size={18}>{ICONS.back}</Icon>
          </button>
          <button
            type="button"
            className="sx-slide next"
            aria-label="Next picture"
            disabled={index === images.length - 1}
            onClick={() => go(index + 1)}
          >
            <Icon size={18}>{ICONS.back}</Icon>
          </button>
          <div className="sx-dots" aria-hidden="true">
            {images.map((im, i) => (
              <span key={im.id} data-on={i === index ? "true" : undefined} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function FlareCard({
  flare,
  onChange,
  detail = false,
}: {
  flare: SocialFlare;
  onChange?: (f: SocialFlare) => void;
  detail?: boolean;
}) {
  const [current, setCurrent] = useState(flare),
    [share, setShare] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [copied, setCopied] = useState(false);
  const act = async (action: string, on: boolean) => {
    setBusy(true);
    setError("");
    try {
      const { flare: updated } = await socialApi("flares/" + current.id + "/reaction", {
        action,
        on,
      });
      setCurrent(updated);
      onChange?.(updated);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="sx-flare socialFlare" data-detail={detail ? "true" : undefined}>
      <header className="sx-flareHead">
        <SocialLink className="sx-who" href={"/social/profiles/" + current.profile_id}>
          <Avatar name={current.name} verified={current.verified === 1} />
          <span className="sx-whoText">
            <strong>
              {current.name}
              {current.verified === 1 && <VerifiedBadge />}
            </strong>
            <small>
              {typeLabel(current.type)} ·{" "}
              <time dateTime={current.created_at}>{timeAgo(current.created_at)}</time>
            </small>
          </span>
        </SocialLink>
        {current.status === "published" && (
          <MoreMenu label="More actions">
            <button
              type="button"
              className="sx-menuItem"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    new URL("/social/flares/" + current.id, location.origin).href,
                  );
                  setCopied(true);
                } catch {
                  setError("COPY_LINK_UNAVAILABLE");
                }
              }}
            >
              {copied ? "Link copied" : "Copy link"}
            </button>
            <ReportButton variant="menu" type="flare" id={current.id} />
          </MoreMenu>
        )}
      </header>
      <FlareImages flare={current} detail={detail} />
      {current.status === "published" && (
        <div className="sx-actions socialActions" id={detail ? "flare-actions" : undefined}>
          {(["hit", "miss"] as const).map((k) => (
            <button
              type="button"
              disabled={busy}
              key={k}
              aria-pressed={current.mine === k}
              aria-label={k === "hit" ? "Hit" : "Miss"}
              className={"sx-act " + k}
              onClick={() => act(k, current.mine !== k)}
            >
              <Icon size={20}>{ICONS[k]}</Icon>
              <span>{current[k] || (k === "hit" ? "Hit" : "Miss")}</span>
            </button>
          ))}
          <SocialLink className="sx-act" href={"/social/comments/" + current.id} aria-label="Reply">
            <Icon size={20}>{ICONS.reply}</Icon>
            <span>Reply</span>
          </SocialLink>
          <button
            type="button"
            className="sx-act"
            aria-label="Flip"
            aria-pressed={!!current.flipped}
            onClick={() => setShare(true)}
          >
            <Icon size={20}>{ICONS.flip}</Icon>
            <span>{current.flip || "Flip"}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            className="sx-act save"
            aria-label={current.saved ? "Saved to Bunker" : "Save to Bunker"}
            aria-pressed={!!current.saved}
            onClick={() => act("bunker", !current.saved)}
          >
            <Icon size={20}>{ICONS.save}</Icon>
          </button>
        </div>
      )}
      {current.caption && (
        <p className="sx-caption socialCaption">
          <SocialLink href={"/social/profiles/" + current.profile_id}>{current.name}</SocialLink>{" "}
          {current.caption}
        </p>
      )}
      {current.status === "draft" && (
        <div className="sx-draftBar">
          <span>Draft · only you can see this</span>
          <SocialLink className="sx-btn ghost sm" href={"/social/create?draft=" + current.id}>
            Edit draft
          </SocialLink>
        </div>
      )}
      {error && (
        <p className="sx-alert" role="alert">
          {error.replaceAll("_", " ")}
        </p>
      )}
      {share && (
        <SocialModal title="Flip this Flare" close={() => setShare(false)}>
          <p className="sx-note">
            Flipping shares {current.name}&apos;s Flare with the people who follow you.
          </p>
          <div className="sx-stack">
            <button
              type="button"
              disabled={busy}
              className="sx-btn primary"
              onClick={async () => {
                if (await act("flip", !current.flipped)) setShare(false);
              }}
            >
              <Icon size={18}>{ICONS.flip}</Icon>
              {current.flipped ? "Remove Flip" : "Flip to my followers"}
            </button>
            <SocialLink className="sx-btn ghost" href={"/social/messages?flare=" + current.id}>
              <Icon size={18}>{ICONS.send}</Icon>
              Send in a message
            </SocialLink>
          </div>
        </SocialModal>
      )}
    </article>
  );
}

/**
 * A Flare posted by a verified brand or creator channel. It is the channel's own 4:5 picture and
 * words; Hit, Miss, Reply and Flip belong to member Flares, so the card leads to the channel.
 */
export function BrandFlareCard({ flare }: { flare: BrandFeedFlare }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <article className="sx-flare socialFlare sx-brandFlare">
      <header className="sx-flareHead">
        <SocialLink className="sx-who" href={flare.channel.href}>
          <Avatar name={flare.channel.name} verified />
          <span className="sx-whoText">
            <strong>
              {flare.channel.name}
              <VerifiedBadge />
            </strong>
            <small>
              {flare.channel.type === "creator" ? "Creator channel" : "Brand channel"} ·{" "}
              <time dateTime={flare.created_at}>{timeAgo(flare.created_at)}</time>
            </small>
          </span>
        </SocialLink>
      </header>
      <div className="sx-flareMedia">
        <button
          type="button"
          className="sx-brandFlareTrigger"
          onClick={() => setOpen(true)}
          aria-label={"Open " + flare.channel.name + "'s Flare"}
        >
          <img
            className="sx-brandFlareImage"
            src={flare.image.src}
            alt={flare.image.alt}
            width={1080}
            height={1350}
            loading="lazy"
            decoding="async"
          />
        </button>
      </div>
      {flare.caption && (
        <p className="sx-caption socialCaption">
          <SocialLink href={flare.channel.href}>{flare.channel.name}</SocialLink> {flare.caption}
        </p>
      )}
      <div className="sx-brandFlareFoot">
        <button type="button" className="sx-btn ghost sm" onClick={() => setOpen(true)}>
          View post
        </button>
        <SocialLink className="sx-btn ghost sm" href={flare.channel.href}>
          Visit {flare.channel.name}
        </SocialLink>
      </div>
      {open && (
        <SocialModal title={flare.channel.name} close={() => setOpen(false)}>
          <div className="sx-brandModalBody">
            <img
              className="sx-brandModalImage"
              src={flare.image.src}
              alt={flare.image.alt}
              width={1080}
              height={1350}
            />
            {flare.caption && <p className="sx-brandModalCaption">{flare.caption}</p>}
            <p className="sx-quiet">
              {flare.channel.type === "creator" ? "Creator channel" : "Brand channel"} ·{" "}
              <time dateTime={flare.created_at}>{timeAgo(flare.created_at)}</time>
            </p>
            <div className="sx-modalActions">
              <SocialLink className="sx-btn primary" href={flare.channel.href}>
                Visit {flare.channel.name}
              </SocialLink>
              <button
                type="button"
                className="sx-btn ghost"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(new URL(flare.href, location.origin).href);
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? "Link copied" : "Copy link"}
              </button>
            </div>
          </div>
        </SocialModal>
      )}
    </article>
  );
}

export function FlareList({ items }: { items: Array<SocialFlare | BrandFeedFlare> }) {
  return (
    <div className="sx-feed socialFeed">
      {items.map((f) =>
        "source" in f && f.source === "brand" ? (
          <BrandFlareCard key={"brand-" + f.id} flare={f} />
        ) : (
          <FlareCard key={f.id + (f as SocialFlare).version} flare={f as SocialFlare} />
        ),
      )}
    </div>
  );
}

/** A Flare as a square tile in a profile grid. */
export function FlareTile({ flare }: { flare: SocialFlare }) {
  const image = flare.images[0];
  return (
    <SocialLink className="sx-tile" href={"/social/flares/" + flare.id} aria-label="Open Flare">
      {image ? (
        <img
          src={"/api/social/images/" + image.id + "?width=360"}
          alt={image.alt}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <SocialEmptyTile />
      )}
      <span className="sx-tileStats">
        <Icon size={14}>{ICONS.hit}</Icon>
        {flare.hit}
        {flare.images.length > 1 && <em>{flare.images.length}</em>}
      </span>
    </SocialLink>
  );
}

export function FollowButton({
  profile,
  onChange,
}: {
  profile: SocialProfile & { following?: number };
  onChange?: (following: boolean) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [following, setFollowing] = useState(!!profile.following);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        className={"sx-btn sm " + (following ? "ghost" : "primary")}
        aria-pressed={following}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await socialApi("profiles/" + profile.id + "/follow", { on: !following });
            setFollowing(!following);
            onChange?.(!following);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {following ? "Following" : "Follow"}
      </button>
      {error && (
        <p className="sx-alert" role="alert">
          {error.replaceAll("_", " ")}
        </p>
      )}
    </>
  );
}

/** One person in a list: who they are, and a Follow button. */
export function PersonRow({
  profile,
  reload,
  showBio = true,
}: {
  profile: SocialProfile & { following?: number };
  reload?: () => void;
  showBio?: boolean;
}) {
  return (
    <article className="sx-person">
      <SocialLink className="sx-who" href={"/social/profiles/" + profile.id}>
        <Avatar name={profile.name} verified={profile.verified === 1} />
        <span className="sx-whoText">
          <strong>
            {profile.name}
            {profile.verified === 1 && <VerifiedBadge />}
          </strong>
          <small>{typeLabel(profile.type)}</small>
          {showBio && profile.bio && <span className="sx-bioLine">{profile.bio}</span>}
        </span>
      </SocialLink>
      <FollowButton profile={profile} onChange={() => reload?.()} />
    </article>
  );
}

/** Loading, error and sign-in states for any Social request. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="sx-loading" role="status" aria-label={label}>
      <span />
      <span />
      <span />
    </div>
  );
}
