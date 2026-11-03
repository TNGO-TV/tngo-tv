import Link from "next/link";
/** Reuses the navigation glyph paths already used by the site's Watch shell. */
const items = [
  ["Home", "/", "M4 11 12 4l8 7v9h-5v-6H9v6H4z"],
  ["Watch", "/watch", "M4 6h16v12H4zM10 9.5v5l4-2.5z"],
  ["Brands", "/brands", "M5 20V9l7-5 7 5v11M9 20v-6h6v6"],
  [
    "Academy",
    "/academy",
    "M3 9.5 12 5l9 4.5-9 4.5zM7 11.5V16c3 2 7 2 10 0v-4.5",
  ],
  ["News", "/news", "M4 4h16v16H4zM7 8h10M7 12h10M7 16h6"],
  [
    "Account",
    "/account",
    "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-7 8a7 7 0 0 1 14 0",
  ],
] as const;
export function HomeBottomNav() {
  return (
    <nav className="edBottom" aria-label="Phone navigation" data-figma-phone="78:836">
      {items.map(([name, href, path]) => (
        <Link
          prefetch={false}
          key={name}
          href={href}
          aria-current={name === "Home" ? "page" : undefined}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            aria-hidden="true"
          >
            <path d={path} />
          </svg>
          <span>{name}</span>
        </Link>
      ))}
    </nav>
  );
}
