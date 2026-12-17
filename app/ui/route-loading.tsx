import "./route-loading.css";
export function RouteLoading({ name }: { name: string }) {
  return (
    <main className="tngoRouteLoading" aria-busy="true" aria-label={name}>
      <p role="status">Loading {name.toLowerCase()}…</p>
      <div className="tngoRouteLoadingHeading" aria-hidden="true" />
      <div className="tngoRouteLoadingGrid" aria-hidden="true">
        {[0, 1, 2].map((n) => (
          <div className="tngoRouteLoadingCard" key={n} />
        ))}
      </div>
    </main>
  );
}
