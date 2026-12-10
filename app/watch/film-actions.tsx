"use client";
import { FilmViewer } from "./film-viewer";
import { TngoActionIcon } from "../ui/tngo-action-icons";
import { useContext, useEffect, useRef, useState } from "react";

type State = { reaction: "hit" | "miss" | null; bunker: boolean; flipped: boolean };
type Kind = "hit" | "miss" | "bunker" | "flip";
/** Hit, Miss, Bunker and Flip for one film: the viewer's saved state and the actions. */
export function useFilmActions({
  title,
  path,
  filmId,
}: {
  title: string;
  path: string;
  filmId: string;
}) {
  const signedIn = useContext(FilmViewer);
  const [state, setState] = useState<State>({ reaction: null, bunker: false, flipped: false });
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<{ kind: Kind; active: boolean } | null>(null);
  const pending = useRef(false);
  const edited = useRef(false);
  const endpoint = `/api/v1/watch/${encodeURIComponent(filmId)}/actions`;
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    void fetch(endpoint, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (response.ok) {
          const initial = (await response.json()) as State;
          if (!controller.signal.aborted && !edited.current) setState(initial);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [endpoint, signedIn]);
  async function save(kind: Kind, active: boolean) {
    if (!signedIn) {
      window.location.assign(`/sign-in?return_to=${encodeURIComponent(path)}`);
      return;
    }
    if (pending.current) return;
    pending.current = true;
    edited.current = true;
    setBusy(true);
    setRetry(null);
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, active }),
      });
      if (response.status === 401) {
        window.location.assign(`/sign-in?return_to=${encodeURIComponent(path)}`);
        return;
      }
      if (!response.ok) throw Error();
      setState(await response.json());
    } catch {
      setRetry({ kind, active });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function flip() {
    edited.current = true;
    const url = new URL(path, window.location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else await navigator.clipboard.writeText(url);
      setState((previous) => ({ ...previous, flipped: true }));
      if (!signedIn) return;
      await fetch(endpoint, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "flip", active: true }),
      }).catch(() => {});
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setRetry({ kind: "flip", active: true });
    }
  }
  return { state, busy, retry, save, flip };
}
export function FilmActions(props: { title: string; path: string; filmId: string }) {
  const { state, busy, retry, save, flip } = useFilmActions(props);
  return (
    <div className="wxActions" aria-busy={busy}>
      <button
        type="button"
        className="tv-btn-ghost wxActionBtn"
        data-action="hit"
        disabled={busy}
        onClick={() => void save("hit", state.reaction !== "hit")}
        aria-pressed={state.reaction === "hit"}
        data-tv-focus=""
      >
        <TngoActionIcon kind="hit" size={18} />
        <span>Hit</span>
      </button>
      <button
        type="button"
        className="tv-btn-ghost wxActionBtn"
        data-action="miss"
        disabled={busy}
        onClick={() => void save("miss", state.reaction !== "miss")}
        aria-pressed={state.reaction === "miss"}
        data-tv-focus=""
      >
        <TngoActionIcon kind="miss" size={18} />
        <span>Miss</span>
      </button>
      <button
        type="button"
        className="tv-btn-ghost wxActionBtn"
        data-action="flip"
        onClick={() => void flip()}
        aria-pressed={state.flipped}
        data-tv-focus=""
      >
        <TngoActionIcon kind="flip" size={18} />
        <span>Flip</span>
      </button>
      <button
        type="button"
        className="tv-btn-ghost wxActionBtn"
        data-action="bunker"
        disabled={busy}
        onClick={() => void save("bunker", !state.bunker)}
        aria-pressed={state.bunker}
        data-tv-focus=""
      >
        <TngoActionIcon kind="bunker" size={18} />
        <span>Bunker</span>
      </button>
      {retry ? (
        <button
          type="button"
          className="tv-btn-lime"
          onClick={() => void (retry.kind === "flip" ? flip() : save(retry.kind, retry.active))}
          data-tv-focus=""
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}
