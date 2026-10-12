import type { NewsBlock, NewsSpan } from "../../lib/domain/news";

function Spans({ spans }: { spans: NewsSpan[] }) {
  return <>{spans.map((span, index) => {
    let node: React.ReactNode = span.t;
    if (span.c) node = <code>{node}</code>;
    if (span.i) node = <em>{node}</em>;
    if (span.b) node = <strong>{node}</strong>;
    if (span.href) node = <a href={span.href} rel="noopener" target="_blank">{node}</a>;
    return <span key={index}>{node}</span>;
  })}</>;
}

const allItalic = (spans: NewsSpan[]) => spans.length > 0 && spans.every(span => span.i || !span.t.trim());

/** After a story heading, the first italic paragraph is the standfirst and the next is the dateline. */
export function paragraphRoles(blocks: NewsBlock[]): Array<string | undefined> {
  const roles: Array<string | undefined> = [];
  let afterHeading = -1;
  for (const block of blocks) {
    if (block.type === "h2" || block.type === "h3" || block.type === "h4") { afterHeading = 0; roles.push(undefined); continue; }
    if (block.type === "p") {
      const italic = allItalic(block.spans);
      roles.push(italic && afterHeading === 0 ? "newsStandfirst" : italic && afterHeading === 1 ? "newsDateline" : undefined);
      afterHeading = italic && afterHeading >= 0 && afterHeading < 2 ? afterHeading + 1 : -1;
      continue;
    }
    afterHeading = -1; roles.push(undefined);
  }
  return roles;
}

/** Renders a stored article, keeping the Newsroom's headings, italics, links and lists. */
export function ArticleBody({ blocks }: { blocks: NewsBlock[] }) {
  const roles = paragraphRoles(blocks);
  return <div className="newsBody">{blocks.map((block, index) => {
    if (block.type === "h2" || block.type === "h3" || block.type === "h4") {
      const sources = /^sources$/i.test(block.spans.map(s => s.t).join("").trim());
      const Tag = block.type;
      return <Tag key={index} className={sources ? "newsSourcesHeading" : undefined}><Spans spans={block.spans} /></Tag>;
    }
    if (block.type === "p") return <p key={index} className={roles[index]}><Spans spans={block.spans} /></p>;
    if (block.type === "quote") return <blockquote key={index}><Spans spans={block.spans} /></blockquote>;
    if (block.type !== "ul" && block.type !== "ol") return <hr key={index} />;
    const List = block.type;
    return <List key={index}>{block.items.map((item, i) => <li key={i}><Spans spans={item} /></li>)}</List>;
  })}</div>;
}
