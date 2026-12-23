import React from "react";

export type StoreMaker = {
  slug: string;
  name: string;
  href: string;
  logo: string;
  surface: "light" | "dark";
};

/** The brands with a TNGO channel. The shop front shows them while it has no products to list. */
export function StoreMakers({ makers }: { makers: StoreMaker[] }) {
  return (
    <>
      <p className="storeMakersLede">
        Watch the people behind the gear explain how they design it and put it to the test.
      </p>
      {makers.length > 0 ? (
        <ul className="storeMakers">
          {makers.map((maker) => (
            <li key={maker.slug}>
              <a href={maker.href}>
                <span className="storeMakerLogo" data-surface={maker.surface}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={maker.logo} alt="" loading="lazy" />
                </span>
                <span className="storeMakerName">{maker.name}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
