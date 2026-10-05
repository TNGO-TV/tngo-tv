import "./brand-screen.css";

const brands = [
  ["/brands/pof-usa", "POF USA"],
  ["/brands/hardy-rifles", "Hardy Rifles"],
  ["/brands/archon-firearms", "Archon Firearms"],
  ["/brands/grayboe-rifle-stocks", "Grayboe Rifle Stocks"],
] as const;

export function BrandScreen({ title, current }: { title: string; current: string }) {
  return (
    <main className="brandProduct">
      <nav className="brandProductNav" aria-label="Brands">
        {brands.map(([href, label]) => <a key={href} href={href} aria-current={current === href ? "page" : undefined}>{label}</a>)}
      </nav>
      <section className="brandProductFrame" aria-label={title}>
        <p>Brand</p>
        <h1>{title}</h1>
        <p>Official channel.</p>
        <span data-mark="tngo-badge">TNGO verified</span>
      </section>
    </main>
  );
}
