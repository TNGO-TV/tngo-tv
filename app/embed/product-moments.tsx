"use client";

import { OutboundLink } from "../outbound-link";
import Image from "next/image";
import { use, useRef, useState } from "react";
import type { ProductMoment } from "../../lib/domain/product-moment";

export function ProductMoments({
  timeline,
  seconds,
  pause,
}: {
  timeline: Promise<ProductMoment[]>;
  seconds: number;
  pause: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState<ProductMoment | null>(null);
  const moments = use(timeline);
  const ms = seconds * 1000;
  const active = moments.filter((moment) => moment.start_ms <= ms && ms < moment.end_ms);
  const product = opened?.product;

  return (
    <>
      <div className="embedMoments" aria-live="polite">
        {active.map((moment) => (
          <button
            key={moment.id}
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              pause();
              setOpened(moment);
              dialog.current?.showModal();
            }}
          >
            {moment.product.name}
          </button>
        ))}
      </div>
      <dialog
        ref={dialog}
        className="embedProduct"
        aria-labelledby="embed-product-name"
        onClose={() => setOpened(null)}
      >
        <button type="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
        {product && opened && (
          <>
            {product.image_url && (
              <Image unoptimized src={product.image_url} alt="" width={96} height={96} />
            )}
            <strong id="embed-product-name">
              {product.detail_url ? (
                <OutboundLink section="video_showcase" href={product.detail_url} target="_blank">
                  {product.name}
                </OutboundLink>
              ) : (
                product.name
              )}
            </strong>
            <span>
              {Intl.NumberFormat("en-US", {
                style: "currency",
                currency: product.price.currency,
              }).format(Number(product.price.amount))}
            </span>
            <span>{product.delivery}</span>
            <OutboundLink
              section="video_showcase"
              className="embedCart"
              aria-describedby="embed-product-name"
              href={opened.add_to_cart_url}
              target="_blank"
            >
              <svg
                aria-hidden="true"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  d="M2 3h3l3 12h11l3-9H6M9 19h1m7 0h1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Cart
            </OutboundLink>
          </>
        )}
      </dialog>
    </>
  );
}
