import Link from "next/link";
import type { ReactNode } from "react";
import { AccessIcon } from "../access-kit/access-shell";
import type { WelcomeState } from "../../lib/server/welcome-state";
import { PlanChoice } from "./plan-buttons";

type StepState = "done" | "current" | "next";

const INSIDE = [
  {
    href: "/watch",
    title: "Watch",
    text: "Films, series and live broadcasts from independent creators.",
    icon: (
      <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM10 9.5v5l4.5-2.5z" />
    ),
  },
  {
    href: "/academy",
    title: "Academy",
    text: "Courses and lessons taught by qualified instructors.",
    icon: (
      <path d="M3 9.5 12 5l9 4.5-9 4.5zM7 11.5V16c1.4 1.3 3.1 2 5 2s3.6-.7 5-2v-4.5M21 9.5V15" />
    ),
  },
  {
    href: "/brands",
    title: "Brands",
    text: "Official channels run by the makers themselves.",
    icon: <path d="M12 3.5 19 6v5.5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6zM9 12l2.2 2.2L15.5 10" />,
  },
  {
    href: "/news",
    title: "News",
    text: "Independent reporting for shooters.",
    icon: (
      <path d="M5 5h11v14H6.5A1.5 1.5 0 0 1 5 17.5zM16 9h3v8.5a1.5 1.5 0 0 1-3 0M8 8.5h5M8 11.5h5M8 14.5h3" />
    ),
  },
  {
    href: "/social",
    title: "Social",
    text: "Flares, the Bunker and messages with other verified members.",
    icon: (
      <path d="M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H10l-4 3v-3h-.5A1.5 1.5 0 0 1 4 14.5zM8.5 9.5h7M8.5 12.5h4.5" />
    ),
  },
] as const;

function Step({
  number,
  state,
  title,
  children,
}: {
  number: number;
  state: StepState;
  title: string;
  children: ReactNode;
}) {
  return (
    <li
      className="wl-step"
      data-state={state}
      aria-current={state === "current" ? "step" : undefined}
    >
      <div className="wl-stepRail" aria-hidden="true">
        <span className="wl-stepMark">
          {state === "done" ? (
            <svg
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
            >
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
          ) : (
            number
          )}
        </span>
      </div>
      <div className="wl-stepBody">
        <h3>
          {title}
          <span className="wl-stepState">
            {state === "done" ? "Done" : state === "current" ? "Next step" : "Later"}
          </span>
        </h3>
        {children}
      </div>
    </li>
  );
}

/** The first page a new member sees: what TNGO is, and the steps to full membership. */
export function WelcomeView({
  firstName,
  state,
  checkoutReturn = false,
}: {
  firstName: string;
  state: WelcomeState;
  checkoutReturn?: boolean;
}) {
  const paid = state.membership === "active";
  const verified = state.verification === "verified";
  const steps: Record<"plan" | "verify" | "social", StepState> = {
    plan: paid ? "done" : "current",
    verify: verified ? "done" : paid ? "current" : "next",
    social: state.social === "ready" ? "done" : paid && verified ? "current" : "next",
  };
  const done = 1 + [paid, verified, state.social === "ready"].filter(Boolean).length;
  return (
    <main className="wl" id="welcome">
      <section className="wl-hero">
        <div className="wl-wrap wl-heroGrid">
          <div>
            <p className="wl-eyebrow">Welcome to TNGO</p>
            <h1 className="wl-title">
              You&apos;re in{firstName ? <>, {firstName}</> : null}.
              <br />
              <em>Let&apos;s finish setting you up.</em>
            </h1>
            <p className="wl-lead">
              TNGO TV is independent firearms media, built for shooters. Your invitation is
              accepted. Three short steps make you a full member.
            </p>
            <div className="wl-heroActions">
              <a className="wl-btn" href="#membership">
                {paid ? "See your next step" : "Choose your membership"}
              </a>
              <a className="wl-btn wl-btnGhost" href="/watch">
                Start watching
              </a>
            </div>
          </div>
          <aside className="wl-meter" aria-label="Your setup">
            <p className="wl-meterLabel">Your setup</p>
            <p className="wl-meterCount">
              <strong>{done}</strong>
              <span>/ 4 done</span>
            </p>
            <div className="wl-meterBar" aria-hidden="true">
              {[0, 1, 2, 3].map((index) => (
                <i key={index} data-on={index < done ? "" : undefined} />
              ))}
            </div>
            <ul>
              <li data-on="">Invitation accepted</li>
              <li data-on={paid ? "" : undefined}>Membership</li>
              <li data-on={verified ? "" : undefined}>Verification</li>
              <li data-on={state.social === "ready" ? "" : undefined}>Social profile</li>
            </ul>
          </aside>
        </div>
      </section>

      <section className="wl-section" id="membership" aria-labelledby="wl-steps-title">
        <div className="wl-wrap">
          <header className="wl-sectionHead">
            <p className="wl-eyebrow">Full membership</p>
            <h2 id="wl-steps-title">Three steps to full access</h2>
            <p>
              Membership is by invitation only until after SHOT Show. Every member is a paid,
              verified person. It keeps out bots, faceless accounts and keyboard warriors.
            </p>
          </header>
          <ol className="wl-steps">
            <Step number={1} state={steps.plan} title="Choose your membership">
              {paid ? (
                <p>
                  Your membership is active. You can change your plan or payment method in{" "}
                  <a href="/account/billing">Billing</a>.
                </p>
              ) : (
                <>
                  <p>
                    Members get all of Social, live chat, the whole Academy, full video quality and
                    no TNGO ads.
                  </p>
                  {checkoutReturn && (
                    <p className="wl-note" role="status">
                      Just paid? Stripe can take a minute to confirm. Refresh this page shortly and
                      this step will show as done.
                    </p>
                  )}
                  <PlanChoice />
                </>
              )}
            </Step>
            <Step number={2} state={steps.verify} title="Get verified">
              {verified ? (
                <p>You&apos;re verified. All of TNGO is open to you.</p>
              ) : state.verification === "pending" ? (
                <p>
                  Your request is with the TNGO team. Each one is checked by a person, so it can
                  take a little while. This step shows as done here once it&apos;s approved.
                </p>
              ) : (
                <>
                  <p>
                    The TNGO team checks every member by hand. Send your request once your
                    membership is active.
                  </p>
                  <a className={paid ? "wl-btn" : "wl-btn wl-btnGhost"} href="/account/community">
                    {state.verification === "rejected"
                      ? "Send a new request"
                      : "Request verification"}
                  </a>
                </>
              )}
            </Step>
            <Step number={3} state={steps.social} title="Set up your Social profile">
              <p>
                Choose the name people see, write a short bio and pick what you&apos;re into. Then
                post your first Flare.
              </p>
              <Link
                prefetch={false}
                className={steps.social === "current" ? "wl-btn" : "wl-btn wl-btnGhost"}
                href="/social"
              >
                {state.social === "ready" ? "Open Social" : "Set up my profile"}
              </Link>
            </Step>
          </ol>
        </div>
      </section>

      <section className="wl-section wl-sectionAlt" aria-labelledby="wl-inside-title">
        <div className="wl-wrap">
          <header className="wl-sectionHead">
            <p className="wl-eyebrow">What&apos;s inside</p>
            <h2 id="wl-inside-title">Everything TNGO, in one place</h2>
          </header>
          <ul className="wl-inside">
            {INSIDE.map((item) => (
              <li key={item.href}>
                <a href={item.href}>
                  <AccessIcon>{item.icon}</AccessIcon>
                  <strong>{item.title}</strong>
                  <span>{item.text}</span>
                  <b aria-hidden="true">Open →</b>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
