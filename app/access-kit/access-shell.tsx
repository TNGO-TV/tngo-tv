import Link from "next/link";
import type { ReactNode } from "react";
import "./access.css";

/** The four parts of TNGO a new member is joining. Plain descriptions of what exists. */
const PILLARS = [
  {
    key: "watch",
    title: "Watch",
    text: "Films, series and live broadcasts from independent creators.",
    icon: (
      <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM10 9.5v5l4.5-2.5z" />
    ),
  },
  {
    key: "academy",
    title: "Academy",
    text: "Courses and lessons taught by qualified instructors.",
    icon: (
      <path d="M3 9.5 12 5l9 4.5-9 4.5zM7 11.5V16c1.4 1.3 3.1 2 5 2s3.6-.7 5-2v-4.5M21 9.5V15" />
    ),
  },
  {
    key: "brands",
    title: "Brands",
    text: "Official channels run by the makers themselves, each one verified.",
    icon: <path d="M12 3.5 19 6v5.5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6zM9 12l2.2 2.2L15.5 10" />,
  },
  {
    key: "social",
    title: "Social",
    text: "Flares, the Bunker and messages, for verified members only.",
    icon: (
      <path d="M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H10l-4 3v-3h-.5A1.5 1.5 0 0 1 4 14.5zM8.5 9.5h7M8.5 12.5h4.5" />
    ),
  },
] as const;

export function AccessIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="ax-icon"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function AccessPillars({ compact = false }: { compact?: boolean }) {
  return (
    <ul className={compact ? "ax-pillars ax-pillarsCompact" : "ax-pillars"}>
      {PILLARS.map((pillar) => (
        <li key={pillar.key}>
          <AccessIcon>{pillar.icon}</AccessIcon>
          <div>
            <strong>{pillar.title}</strong>
            <span>{pillar.text}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export type AccessStep = { label: string; state: "done" | "current" | "next" };

/** Where the member is in the invitation path. */
export function AccessSteps({ steps }: { steps: AccessStep[] }) {
  return (
    <ol className="ax-steps" aria-label="Your progress">
      {steps.map((step, index) => (
        <li
          key={step.label}
          data-state={step.state}
          aria-current={step.state === "current" ? "step" : undefined}
        >
          <span className="ax-stepMark" aria-hidden="true">
            {step.state === "done" ? (
              <svg
                viewBox="0 0 16 16"
                width="12"
                height="12"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
            ) : (
              index + 1
            )}
          </span>
          <span className="ax-stepLabel">{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** The three steps an invited member walks: account, email, welcome. */
export function invitationSteps(current: 0 | 1 | 2): AccessStep[] {
  return ["Create account", "Verify email", "Accept invitation"].map((label, index) => ({
    label,
    state: index < current ? "done" : index === current ? "current" : "next",
  }));
}

/**
 * The shared screen for every way into TNGO: invitation, sign-up, sign-in and acceptance.
 * A quiet top bar, the case for TNGO on the left and the task on the right. On a phone the
 * task comes straight after a short headline, and the case for TNGO follows it.
 */
export function AccessShell({
  eyebrow,
  title,
  lead,
  barAction,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  barAction?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <div className="ax">
      <header className="ax-bar">
        <Link prefetch={false} className="ax-logo" href="/" aria-label="TNGO TV home">
          <img
            src="/branding/tngo-white-380.webp"
            srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
            sizes="104px"
            width={380}
            height={149}
            alt="TNGO"
          />
        </Link>
        {barAction && (
          <a className="ax-barLink" href={barAction.href}>
            {barAction.label}
          </a>
        )}
      </header>
      <main className="ax-main">
        <section className="ax-stage" aria-label="About TNGO">
          <p className="ax-eyebrow">{eyebrow}</p>
          <h1 className="ax-title">{title}</h1>
          {lead && <p className="ax-lead">{lead}</p>}
          <div className="ax-stagePillars">
            <AccessPillars />
            <p className="ax-terms">
              Membership is $4.99 a month or $49.99 a year. Every member is verified, and joining is
              by invitation only until after SHOT Show.
            </p>
          </div>
        </section>
        <section className="ax-panel">{children}</section>
      </main>
    </div>
  );
}

/** The card that holds the task on an access screen. */
export function AccessCard({
  heading,
  intro,
  children,
  steps,
}: {
  heading: string;
  intro?: ReactNode;
  children: ReactNode;
  steps?: AccessStep[];
}) {
  return (
    <div className="ax-card">
      {steps && <AccessSteps steps={steps} />}
      <h2 className="ax-cardTitle">{heading}</h2>
      {intro && <div className="ax-cardIntro">{intro}</div>}
      {children}
    </div>
  );
}
