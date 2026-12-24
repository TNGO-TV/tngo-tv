import React from "react";

export type StoreMaker = {
  slug: string;
  name: string;
  href: string;
  logo: string;
  logoSet?: string;
};

/** The brands with a TNGO channel. The shop front shows them while it has no products to list. */
export function StoreMakers({ makers }: { makers: StoreMaker[] }) {
  return makers.length > 0 ? (
    <ul className="storeMakers">
      {makers.map((maker) => (
        <li key={maker.slug}>
          <a href={maker.href}>
            {maker.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={maker.logo}
                srcSet={maker.logoSet}
                sizes="(min-width: 760px) 300px, 42vw"
                alt={maker.name}
                loading="lazy"
              />
            ) : (
              <span>{maker.name}</span>
            )}
          </a>
        </li>
      ))}
    </ul>
  ) : null;
}
