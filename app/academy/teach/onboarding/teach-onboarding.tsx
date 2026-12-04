"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { bindDevices } from "../../../figma-layouts/bind";
import {
  FigmaLayoutView,
  type LayoutNode,
  type NodeBinding,
  type RouteLayouts,
} from "../../../figma-layouts/figma-layout-view";
import { bindFooter } from "../../../figma-layouts/footer";
import startData from "../../../figma-layouts/data/academy--teach--onboarding.json";
import stepData from "../../../figma-layouts/data/academy--teach--onboarding--_step.json";
import { academyChannels } from "../../../../lib/domain/academy-layout";
import { hasCustomerSession } from "../../../../lib/client/customer-session";
import {
  instructorOnboardingSteps,
  type InstructorOnboardingStep,
} from "../../../../lib/domain/academy-instructor-application";

const startFrames = startData as unknown as RouteLayouts;
const stepFrames = stepData as unknown as RouteLayouts;
const FORM_ID = "tngo-teach-onboarding";
const START = "/academy/teach/onboarding";
const storageKey = "tngo.teach.onboarding";
const leadTokenKey = "tngo.teach.leadToken";

type Draft = {
  displayName: string;
  bio: string;
  location: string;
  channel: string;
  courseTitle: string;
  courseOutline: string;
  modules: string;
  payoutCountry: string;
  payoutAccountHolder: string;
};
const empty: Draft = {
  displayName: "",
  bio: "",
  location: "",
  channel: "",
  courseTitle: "",
  courseOutline: "",
  modules: "",
  payoutCountry: "",
  payoutAccountHolder: "",
};
type Account = { name: string; email: string } | null;
type Status = { kind: "idle" | "busy" | "done" } | { kind: "error"; message: string };

export const stepPath = (slug: InstructorOnboardingStep) =>
  slug === "account" ? START : `${START}/${slug}`;

/** One field of a step: the frame's label above the frame's input (single line or the taller
 * box), or a live control drawn over the input. */
type Field = {
  label: string;
  name?: keyof Draft;
  multiline?: boolean;
  required?: boolean;
  element?: ReactNode;
};

function fieldsFor(step: InstructorOnboardingStep, draft: Draft, account: Account): Field[] {
  const readOnly = (label: string, value: string): Field => ({
    label,
    element: <input className="figmaBoundInput" aria-label={label} value={value} readOnly />,
  });
  switch (step) {
    case "profile":
      return [
        { label: "Display name", name: "displayName", required: true },
        { label: "Biography", name: "bio", multiline: true, required: true },
        { label: "Location", name: "location" },
      ];
    case "channel":
      return [
        {
          label: "Channel",
          element: (
            <select
              className="figmaBoundSelect"
              form={FORM_ID}
              name="channel"
              aria-label="Channel"
              defaultValue={draft.channel}
              required
            >
              <option value="" disabled />
              {academyChannels.map((channel) => (
                <option key={channel.slug} value={channel.slug}>
                  {channel.name}
                </option>
              ))}
            </select>
          ),
        },
        { label: "Course title", name: "courseTitle", required: true },
        { label: "Outline", name: "courseOutline", multiline: true, required: true },
        { label: "Modules", name: "modules", multiline: true },
      ];
    case "payouts":
      return [
        { label: "Payout country", name: "payoutCountry" },
        { label: "Account holder", name: "payoutAccountHolder" },
      ];
    case "review":
      return [
        readOnly("Account", account?.email ?? ""),
        readOnly("Display name", draft.displayName),
        readOnly("Channel", academyChannels.find((c) => c.slug === draft.channel)?.name ?? ""),
        readOnly("Course title", draft.courseTitle),
        readOnly("Payout country", draft.payoutCountry),
      ];
    default:
      return [];
  }
}

/** /academy/teach/onboarding (frames 360:4064 family) and its steps (360:4221 family). */
export function TeachOnboarding({
  step,
  account,
}: {
  step: InstructorOnboardingStep;
  account: Account;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(empty);
  const [restored, setRestored] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [application, setApplication] = useState("");
  useEffect(() => {
    // Restore the draft after hydration; sessionStorage is not available on the server.
    try {
      const saved = sessionStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setDraft({ ...empty, ...(JSON.parse(saved) as Partial<Draft>) });
    } catch {
      /* storage unavailable */
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    // Only a signed-in member has an application to look up (no request while signed out).
    if (step === "account" || !hasCustomerSession()) return;
    let live = true;
    fetch("/api/academy/instructor-onboarding", { cache: "no-store" })
      .then(
        (response) =>
          (response.ok ? response.json() : null) as Promise<{
            application?: { stageName?: string; status?: string } | null;
          } | null>,
      )
      .then((data) => {
        const found = data?.application;
        if (live && found) setApplication(found.stageName || found.status || "");
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [step]);

  const index = instructorOnboardingSteps.findIndex((s) => s.slug === step);
  const previous = instructorOnboardingSteps[index - 1];
  const nextStep = instructorOnboardingSteps[index + 1];

  function save(patch: Partial<Draft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
    return next;
  }

  async function submit(current: Draft) {
    setStatus({ kind: "busy" });
    try {
      let leadToken = "";
      try {
        leadToken = sessionStorage.getItem(leadTokenKey) || "";
      } catch {
        /* storage unavailable */
      }
      const response = await fetch("/api/academy/instructor-onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...current,
          modules: current.modules.split("\n"),
          leadToken: leadToken || undefined,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) return setStatus({ kind: "error", message: data.message ?? "Try again." });
      try {
        sessionStorage.removeItem(storageKey);
        sessionStorage.removeItem(leadTokenKey);
      } catch {
        /* storage unavailable */
      }
      setStatus({ kind: "done" });
    } catch {
      setStatus({ kind: "error", message: "Try again." });
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const patch: Partial<Draft> = {};
    for (const key of Object.keys(empty) as Array<keyof Draft>) {
      const value = form.get(key);
      if (typeof value === "string") patch[key] = value;
    }
    const current = save(patch);
    if (nextStep) router.push(stepPath(nextStep.slug));
    else void submit(current);
  }

  if (step === "account") return <StartView account={account} />;

  const fields = fieldsFor(step, draft, account);
  const message =
    status.kind === "done"
      ? "Application submitted."
      : status.kind === "error"
        ? status.message
        : status.kind === "busy"
          ? "Saving…"
          : application;
  const name = instructorOnboardingSteps[index]?.name ?? "";
  const bindings = bindDevices(stepFrames, (tree, set) => {
    const panel = tree.section("Profile");
    if (panel) {
      const items = tree.children(panel);
      const title = items[0];
      const labels = items.filter((node) => node.text !== null && node !== title);
      const inputs = items.filter((node) => tree.base(node) === "Input");
      const single = inputs.find((node) => (node.box?.[3] ?? 0) < 60) ?? inputs[0];
      const multi = inputs.find((node) => (node.box?.[3] ?? 0) >= 60) ?? single;
      const actions = items.find((node) => tree.base(node) === "Actions");
      const buttons = actions ? tree.find(actions, "Button") : [];
      const back = buttons.find((node) => tree.textIn(node)?.text === "Back");
      const forward = buttons.find((node) => tree.textIn(node)?.text === "Save and continue");
      const list: NonNullable<NodeBinding["list"]> = [];
      if (title)
        list.push({
          key: "title",
          template: title.id,
          bindings: { [title.id]: { text: name, heading: "h2" } },
        });
      fields.forEach((field, at) => {
        const label = labels[0];
        if (label)
          list.push({
            key: "label" + at,
            template: label.id,
            bindings: { [label.id]: { text: field.label } },
          });
        const input = field.multiline ? multi : single;
        if (input)
          list.push({
            key: "input" + at,
            template: input.id,
            bindings: {
              [input.id]: field.element
                ? { element: field.element }
                : {
                    input: {
                      form: FORM_ID,
                      name: field.name!,
                      label: field.label,
                      value: draft[field.name!],
                      required: field.required,
                      multiline: field.multiline,
                    },
                  },
            },
          });
      });
      if (actions && status.kind !== "done") {
        const actionBindings: Record<string, NodeBinding> = {};
        if (back)
          actionBindings[back.id] = previous
            ? { href: stepPath(previous.slug), label: "Back" }
            : { onClick: () => undefined, disabled: true, label: "Back" };
        if (forward) {
          const text = nextStep ? "Save and continue" : "Submit";
          actionBindings[forward.id] = {
            submit: FORM_ID,
            disabled: status.kind === "busy",
            label: text,
            flow: true,
          };
          const label = tree.textIn(forward);
          if (label) actionBindings[label.id] = { text };
        }
        list.push({ key: "actions", template: actions.id, bindings: actionBindings });
      }
      set(panel, { list, listLayout: { grow: true } });
    }
    const review = tree.section("Application review");
    if (review && message) {
      const line = tree.children(review)[1];
      set(line, { text: message });
    }
    bindFooter(tree, set);
  });
  return (
    <>
      <form id={FORM_ID} onSubmit={onSubmit} hidden />
      <FigmaLayoutView
        key={restored ? "draft" : "empty"}
        layouts={stepFrames}
        bindings={bindings}
      />
    </>
  );
}

/** The first step: the member's own account, then Continue to the profile. A visitor creates
 * an account first and comes back to the profile. */
function StartView({ account }: { account: Account }) {
  const bindings = bindDevices(startFrames, (tree, set) => {
    const panel = tree.section("Account");
    if (panel) {
      const items = tree.children(panel);
      const field = (label: string) => {
        const at = items.findIndex((node: LayoutNode) => node.text === label);
        const input = items[at + 1];
        return at >= 0 && input && tree.base(input) === "Input" ? input : undefined;
      };
      for (const [label, value] of [
        ["Name", account?.name ?? ""],
        ["Email", account?.email ?? ""],
      ] as const)
        set(field(label), {
          element: (
            <input
              className="figmaBoundInput"
              aria-label={label}
              value={value}
              readOnly
              disabled={!account}
            />
          ),
        });
      for (const button of tree.find(panel, "Button"))
        if (tree.textIn(button)?.text === "Continue")
          set(button, {
            href: account
              ? stepPath("profile")
              : `/sign-up?return_to=${encodeURIComponent(stepPath("profile"))}`,
            label: "Continue",
          });
    }
    const progress = tree.section("Onboarding progress");
    const line = progress && tree.children(progress)[1];
    if (line?.text)
      set(line, {
        links: line.text.split(/(\s*·\s*)/).map((part) => {
          const found = instructorOnboardingSteps.find((s) => s.name === part.trim());
          return { text: part, href: found ? stepPath(found.slug) : undefined };
        }),
      });
    bindFooter(tree, set);
  });
  return <FigmaLayoutView layouts={startFrames} bindings={bindings} />;
}
