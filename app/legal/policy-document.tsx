import { PublicAnchor } from "../figma-layouts/visitor-navigation";
import { Fragment, type ReactNode } from "react";

// Only the reviewed, bundled policy copy is rendered. Text remains React-escaped.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**"))
      return <strong key={i}>{inline(part.slice(2, -2))}</strong>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link && /^(\/legal\/|mailto:)/.test(link[2]))
      return (
        <PublicAnchor key={i} href={link[2]}>
          {link[1]}
        </PublicAnchor>
      );
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function PolicyDocument({ markdown }: { markdown: string }) {
  return markdown
    .trim()
    .split(/\n\s*\n/)
    .map((block, index) => {
      if (block.startsWith("# ")) return <h1 key={index}>{inline(block.slice(2))}</h1>;
      if (block.startsWith("## ")) return <h2 key={index}>{inline(block.slice(3))}</h2>;
      const lines = block.split("\n");
      if (lines.every((line) => line.startsWith("|"))) {
        const cells = (line: string) =>
          line
            .split("|")
            .slice(1, -1)
            .map((cell) => cell.trim());
        return (
          <table key={index}>
            <thead>
              <tr>
                {cells(lines[0]).map((cell, i) => (
                  <th scope="col" key={i}>
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.slice(2).map((line, i) => (
                <tr key={i}>
                  {cells(line).map((cell, j) => (
                    <td key={j}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      }
      if (lines.every((line) => line.startsWith("- ")))
        return (
          <ul key={index}>
            {lines.map((line, i) => (
              <li key={i}>{inline(line.slice(2))}</li>
            ))}
          </ul>
        );
      if (lines.every((line) => /^\d+\. /.test(line)))
        return (
          <ol key={index}>
            {lines.map((line, i) => (
              <li key={i}>{inline(line.replace(/^\d+\. /, ""))}</li>
            ))}
          </ol>
        );
      return <p key={index}>{inline(block)}</p>;
    });
}
