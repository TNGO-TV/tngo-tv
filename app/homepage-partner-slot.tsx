"use client";

import { OutboundLink } from "./outbound-link";
import { useEffect, useRef, useState } from "react";

export type PublicPartnerMessage = {
  id: string;
  version: number;
  slotKey: "home_after_origin" | "home_after_hunting" | "home_before_events";
  disclosureLabel: "partner_message" | "presented_by" | "tngo_house_message";
  paidPlacement?: boolean;
  partnerName: string;
  headline: string;
  body: string;
  ctaLabel: string;
  presentationTheme: "signal" | "field" | "studio";
  assetUrl: string | null;
  altText: string;
  clickUrl: string | null;
  trackingUrl?: string | null;
};

export function HomepagePartnerSlot({
  slot,
  enabled,
}: {
  slot: PublicPartnerMessage["slotKey"];
  enabled: boolean;
}) {
  const [message, setMessage] = useState<PublicPartnerMessage | null | undefined>(undefined);
  const containerRef = useRef<HTMLElement | null>(null);
  const recordedRef = useRef("");

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/partners/home?slot=${encodeURIComponent(slot)}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("placement unavailable");
        return response.json() as Promise<{ messages: PublicPartnerMessage[] }>;
      })
      .then((payload) => active && setMessage(payload.messages[0] ?? null))
      .catch(() => active && setMessage(null));
    return () => {
      active = false;
    };
  }, [slot]);

  useEffect(() => {
    if (
      !enabled ||
      !message ||
      !containerRef.current ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const impressionKey = `${message.id}:${message.version}:${message.slotKey}`;
    if (recordedRef.current === impressionKey) return;
    let timer = 0;
    let cancelled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some(
          (entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5,
        );
        window.clearTimeout(timer);
        if (!visible) return;
        timer = window.setTimeout(() => {
          if (cancelled || recordedRef.current === impressionKey) return;
          recordedRef.current = impressionKey;
          void fetch(`/api/v1/partners/${encodeURIComponent(message.id)}/impression`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              sessionId: partnerSessionId(),
              messageVersion: message.version,
              slotKey: message.slotKey,
            }),
            keepalive: true,
          });
        }, 1_000);
      },
      { threshold: [0.5] },
    );
    observer.observe(containerRef.current);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [enabled, message]);

  if (message === undefined) {
    return (
      <aside className="homepagePartnerPlacement partnerPlacementLoading" aria-hidden="true">
        <span />
      </aside>
    );
  }
  if (!message) return null;
  return (
    <aside
      ref={containerRef}
      className="homepagePartnerPlacement"
      aria-label={disclosureText(message)}
    >
      <PartnerMessageCreative message={message} />
    </aside>
  );
}

export function PartnerMessageCreative({ message }: { message: PublicPartnerMessage }) {
  const [failedAssetUrl, setFailedAssetUrl] = useState<string | null>(null);

  const content = (
    <>
      <div className="partnerCreativeVisual">
        {message.assetUrl && failedAssetUrl !== message.assetUrl ? (
          <img
            src={message.assetUrl}
            srcSet={`${message.assetUrl} 1x`}
            width={1600}
            height={900}
            loading="lazy"
            alt={message.altText}
            onError={() => setFailedAssetUrl(message.assetUrl)}
          />
        ) : (
          <div className="partnerCreativeHouseArt" aria-hidden="true">
            <img
              className="partnerHouseMark"
              src="/branding/tngo-icon.png"
              srcSet="/branding/tngo-icon.png 1x"
              width={64}
              height={64}
              loading="lazy"
              alt=""
            />
            <span>OWNED SIGNAL</span>
          </div>
        )}
      </div>
      <div className="partnerCreativeCopy">
        <span className="partnerDisclosure">{disclosureText(message)}</span>
        <strong>{message.headline}</strong>
        {message.body && <p>{message.body}</p>}
        {message.ctaLabel && (
          <b>
            {message.ctaLabel} <i aria-hidden="true">→</i>
          </b>
        )}
      </div>
    </>
  );

  return message.clickUrl ? (
    <OutboundLink
      section="homepage"
      entityName={message.partnerName}
      paidPlacement={message.paidPlacement}
      className={`partnerCreative partnerCreative-${message.presentationTheme}`}
      href={message.clickUrl}
      onClick={() => {
        if (message.trackingUrl)
          void fetch(message.trackingUrl, { cache: "no-store", keepalive: true }).catch(() => {});
      }}
    >
      {content}
    </OutboundLink>
  ) : (
    <div className={`partnerCreative partnerCreative-${message.presentationTheme}`}>{content}</div>
  );
}

function disclosureText(message: Pick<PublicPartnerMessage, "disclosureLabel" | "partnerName">) {
  if (message.disclosureLabel === "tngo_house_message") return "TNGO house message";
  if (message.disclosureLabel === "presented_by") return `Presented by ${message.partnerName}`;
  return `Partner message · ${message.partnerName}`;
}

function partnerSessionId() {
  const key = "tngo:first-party-message-session";
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.sessionStorage.setItem(key, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}
