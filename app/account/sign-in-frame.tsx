import {
  FigmaLayoutView,
  type LayoutNode,
  type RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";
import { AccountPanel } from "./account-panel";
import layouts from "../figma-layouts/data/sign-in.json";

/** /sign-in (frames 82:14072 family): the frame's sign-in card holds the account provider's
 * sign-in (email first, then password, a code or two-step sign-in as the account needs). */
export function SignInFrame({ returnTo, enabled }: { returnTo: string; enabled: boolean }) {
  const frames = layouts as unknown as RouteLayouts;
  const bindings = bindDevices(frames, (tree, set) => {
    const card = tree
      .descendants(tree.root)
      .find((node: LayoutNode) => node.text === null && node.name === "Sign in");
    set(card, {
      grow: true,
      element: (
        <div className="signInFrameCard">
          {enabled ? (
            <AccountPanel mode="sign-in" returnTo={returnTo} />
          ) : (
            <p role="status">Account access is unavailable.</p>
          )}
        </div>
      ),
    });
    bindFooter(tree, set);
  });
  return <FigmaLayoutView layouts={frames} bindings={bindings} />;
}
