"use client";
import { useEffect, useState, type FormEvent } from "react";
import "./capacity.css";
type Channel = {
  id: string;
  slug: string;
  name: string;
  plan: "standard" | "premium";
  version: number;
};
type Capabilities = {
  channelId: string;
  plan: "standard" | "premium";
  version: number;
  featuredLimit: number;
  productLimit: number;
};
export function BrandCapacityPanel() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [slug, setSlug] = useState("");
  const [plan, setPlan] = useState<"standard" | "premium">("standard");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const selected = channels.find((c) => c.slug === slug);
  const dirty = Boolean(selected && (plan !== selected.plan || reason.trim()));
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const all: Channel[] = [];
      let after: string | null = "";
      do {
        const response: Response = await fetch(
          "/api/studio/brand-capabilities" + (after ? "?after=" + encodeURIComponent(after) : ""),
          { cache: "no-store", signal: controller.signal },
        );
        const body = (await response.json()) as {
          channels?: Channel[];
          nextAfterId?: unknown;
          message?: string;
        };
        if (!response.ok) throw new Error(body.message ?? "Brand capacities could not be loaded.");
        if (
          !Array.isArray(body.channels) ||
          body.channels.some(
            (c: Channel) =>
              !c.id ||
              !c.slug ||
              !c.name ||
              !["standard", "premium"].includes(c.plan) ||
              !Number.isSafeInteger(c.version),
          )
        )
          throw new Error("Brand capacity response is unavailable.");
        all.push(...body.channels);
        if (
          body.nextAfterId !== null &&
          (typeof body.nextAfterId !== "string" || body.nextAfterId === after || all.length > 5000)
        )
          throw new Error("Brand capacity listing is incomplete.");
        after = typeof body.nextAfterId === "string" ? body.nextAfterId : null;
      } while (after);
      if (controller.signal.aborted) return;
      setChannels(all);
      setSlug(all[0]?.slug ?? "");
      setPlan(all[0]?.plan ?? "standard");
      setError("");
    }
    void load()
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Brand capacities could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response: Response = await fetch(
        "/api/studio/brand-capabilities/" + encodeURIComponent(selected.slug),
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedVersion: selected.version, plan, reason: reason.trim() }),
        },
      );
      const body = (await response.json()) as { capabilities?: Capabilities; message?: string };
      if (!response.ok) throw new Error(body.message ?? "Capacity could not be saved.");
      const value = body.capabilities as Capabilities;
      if (
        value?.channelId !== selected.id ||
        value.plan !== plan ||
        value.version !== selected.version + 1
      )
        throw new Error("The saved capacity could not be verified. Refresh its saved state.");
      setChannels((current) =>
        current.map((c) =>
          c.id === selected.id ? { ...c, plan: value.plan, version: value.version } : c,
        ),
      );
      setReason("");
      setNotice("Brand capacity saved. Billing and publication remain unchanged.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Capacity could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  async function refreshSaved() {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response: Response = await fetch(
        "/api/studio/brand-capabilities/" + encodeURIComponent(selected.slug),
        { cache: "no-store" },
      );
      const body = (await response.json()) as { capabilities?: Capabilities; message?: string };
      if (!response.ok) throw new Error(body.message ?? "Saved capacity could not be refreshed.");
      const value = body.capabilities as Capabilities;
      if (
        value?.channelId !== selected.id ||
        !["standard", "premium"].includes(value.plan) ||
        !Number.isSafeInteger(value.version)
      )
        throw new Error("Saved capacity is unavailable.");
      setChannels((current) =>
        current.map((c) =>
          c.id === selected.id ? { ...c, plan: value.plan, version: value.version } : c,
        ),
      );
      setNotice(
        "Saved state refreshed. Your proposed plan and reason are retained; review them before saving.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saved capacity could not be refreshed.");
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <p role="status">Loading Brand capacities…</p>;
  if (!channels.length)
    return (
      <section className="brandCapacity">
        <p role={error ? "alert" : "status"}>
          {error || "No active Brand workspaces are available."}
        </p>
        {error && (
          <button
            onClick={() => {
              setLoading(true);
              setRetry((n) => n + 1);
            }}
          >
            Retry
          </button>
        )}
      </section>
    );
  return (
    <section className="brandCapacity">
      {error && (
        <p role="alert" className="brandCapacityError">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <label>
        Brand workspace
        <select
          value={slug}
          disabled={busy || dirty}
          onChange={(event) => {
            const next = channels.find((c) => c.slug === event.target.value);
            if (next) {
              setSlug(next.slug);
              setPlan(next.plan);
              setReason("");
              setError("");
              setNotice("");
            }
          }}
        >
          {channels.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {dirty && <p>Save or discard your changes before switching workspaces.</p>}
      {selected && (
        <form onSubmit={save}>
          <p>
            Saved capacity:{" "}
            <strong>
              {selected.plan === "premium"
                ? "Premium · 12 featured + 12 product"
                : "Unconfirmed fallback · 3 featured + 3 product"}
            </strong>
          </p>
          <label>
            Capacity setting
            <select
              value={plan}
              disabled={busy}
              onChange={(event) => setPlan(event.target.value as "standard" | "premium")}
            >
              <option value="standard">Unconfirmed fallback · 3 featured + 3 product</option>
              <option value="premium">Premium · 12 featured + 12 product</option>
            </select>
          </label>
          <p>
            Premium capacity of 12 featured and 12 product placements is owner-approved. The
            existing 3 + 3 fallback policy is not confirmed.
          </p>
          <label>
            Reason
            <textarea
              value={reason}
              disabled={busy}
              minLength={8}
              maxLength={400}
              required
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <p>
            Capacity applies to reviewed placements. Changing it does not publish media or create a
            charge.
          </p>
          <div className="brandCapacityActions">
            <button type="submit" disabled={busy || reason.trim().length < 8}>
              {busy ? "Working…" : "Save capacity"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPlan(selected.plan);
                setReason("");
                setError("");
                setNotice("");
              }}
            >
              Discard changes
            </button>
            <button type="button" disabled={busy} onClick={() => void refreshSaved()}>
              Refresh saved state
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
