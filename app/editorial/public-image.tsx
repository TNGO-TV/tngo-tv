"use client";

import Image from "next/image";
import type { ComponentPropsWithRef } from "react";
import { publicImageVariants } from "../../lib/domain/brand-presentation";

type Props = Omit<ComponentPropsWithRef<"img">, "src" | "width" | "height" | "alt"> & {
  src: string | undefined;
  alt: string;
  width: number | `${number}`;
  height: number | `${number}`;
};

const originalSource = ({ src }: { src: string }) => src;

/** The vinext image loader forwards native image attributes and refs. Preserve the
 * provider's original URL and select an authorized rendition through its native srcset. */
export function PublicImage({ src, srcSet, sizes, width, height, alt, loading, ...props }: Props) {
  if (!src) return null;
  const candidates = publicImageVariants(src, Number(width), srcSet);
  const native = { ...props, srcSet: candidates ?? srcSet ?? `${src} 1x` };
  const layoutSize =
    sizes ?? (candidates ? `(max-width: ${width}px) 100vw, ${width}px` : undefined);
  const priority = props.fetchPriority === "high";
  return (
    <>
      {priority && (
        <link
          rel="preload"
          as="image"
          href={src}
          imageSrcSet={native.srcSet}
          imageSizes={layoutSize}
          fetchPriority="high"
        />
      )}
      <Image
        {...native}
        loader={originalSource}
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes={layoutSize}
        loading={loading ?? (priority ? "eager" : "lazy")}
      />
    </>
  );
}
