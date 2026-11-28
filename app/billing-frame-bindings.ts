import type { LayoutNode, NodeBinding, RouteLayouts } from "./figma-layouts/figma-layout-view";
import { bindDevices } from "./figma-layouts/bind";

export type BillingRowAction = { label: string; onClick: () => void; disabled?: boolean };
export type BillingRowView = {
  id: string;
  title: string;
  label: string;
  actions: BillingRowAction[];
};
export type BillingFrameInput = {
  formId: string;
  fields: readonly string[];
  nav: readonly (readonly [string, string])[];
  list: string;
  rows: BillingRowView[];
  busy: boolean;
  signedIn: boolean;
  extra?: { label: string; onClick: () => void; disabled?: boolean };
};

/** BillingPage frames (account, booking and Studio billing): navigation tabs, the Details form
 * over the frame's fields, the list's records with their row action, and the page action. */
export function billingFrameBindings(layouts: RouteLayouts, input: BillingFrameInput) {
  return bindDevices(layouts, (tree, set) => {
    const navigation =
      tree.section("Navigation") ??
      tree
        .descendants(tree.root)
        .find(
          (node) =>
            node.text === null &&
            /navigation/i.test(node.name) &&
            node.name !== "Footer navigation",
        );
    if (navigation)
      for (const tab of tree.find(navigation, "Tab")) {
        const label = tree.textIn(tab)?.text;
        const target = input.nav.find(([name]) => name === label);
        if (target) set(tab, { href: target[1] });
      }
    const details = tree.section("Details");
    if (details) {
      for (const field of input.fields) {
        const group = tree.children(details).find((node) => tree.base(node) === field);
        const box = group && (tree.find(group, "Field")[0] ?? tree.find(group, "Input")[0]);
        set(box, {
          input: {
            form: input.formId,
            name: field,
            label: field,
            required: field !== "Creator",
            type: ["Starts", "Ends"].includes(field) ? "datetime-local" : "text",
          },
        });
      }
      const submit = tree.children(details).find((node) => tree.base(node) === "Button");
      set(submit, {
        submit: input.formId,
        disabled: input.busy,
        label: tree.textIn(submit ?? details)?.text ?? undefined,
      });
    }
    const list = tree
      .sections(input.list)
      .find((node) => tree.children(node).some((child) => child.text === null));
    const records = list ? tree.children(list).filter((node) => node.text === null) : [];
    records.forEach((record, index) => {
      const row = input.rows[index];
      if (!row) return;
      set(tree.textNamed(record, "Title"), { text: row.title });
      if (row.label) set(tree.textNamed(record, "Label"), { text: row.label });
      for (const button of tree.find(record, "Button")) {
        const action = row.actions.find((item) => item.label === tree.textIn(button)?.text);
        if (action)
          set(button, {
            onClick: action.onClick,
            disabled: input.busy || action.disabled,
            label: `${action.label} ${row.title}`,
          });
      }
    });
    if (input.extra) {
      const extra = tree
        .find(tree.root, "Button")
        .find((button: LayoutNode) => tree.textIn(button)?.text === input.extra!.label);
      set(extra, { onClick: input.extra.onClick, disabled: input.extra.disabled || input.busy });
    }
  });
}

export type { NodeBinding };
