import Link from "../figma-layouts/visitor-navigation";
import "./editorial.css";
export function RowHeading({
  title,
  href,
  children,
}: {
  title: string;
  href: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="edRowHead">
      <div>
        <h2>{title}</h2>
        {children}
      </div>
      <Link prefetch={false} href={href} aria-label={`More ${title}`}>
        More
      </Link>
    </header>
  );
}
