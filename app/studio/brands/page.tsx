import Link from "next/link";
export default function BrandsStudio() {
  return (
    <main className="operationsWorkspace">
      <h1>Brands</h1>
      <p>Manage official brand channels, their media and incoming enquiries.</p>
      <div className="operationsWorkspaceLinks">
        <Link href="/studio/brands/capacity" prefetch={false}>
          <h2>Brand presentation capacity</h2>
          <p>Configure approved Standard or Premium featured and product placements.</p>
          <span>Manage capacity →</span>
        </Link>
        <a href="/channel-studio">
          <h2>Official channel workspaces</h2>
          <p>Select a brand to manage its channel, media and distribution plans.</p>
          <span>Open Channel Studio ↗</span>
        </a>
        <a href="/studio/intake">
          <h2>Upload brand media</h2>
          <p>Choose the brand and add video masters to its private archive.</p>
          <span>Upload media →</span>
        </a>
        <a href="/studio/media-review">
          <h2>Review & release</h2>
          <p>Check artwork, rights and presentation before releasing approved media.</p>
          <span>Review media →</span>
        </a>
        <a href="/studio/enquiries">
          <h2>Brand enquiries</h2>
          <p>Read and manage enquiries received through official brand channels.</p>
          <span>Open enquiries →</span>
        </a>
      </div>
    </main>
  );
}
